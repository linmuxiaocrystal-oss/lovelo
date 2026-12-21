import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  Calendar,
  Heart,
  Lock,
  MessageCircleHeart,
  Reply,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMotion } from '../context/MotionContext';
import { api, type CoordComment, type CoordEntry } from '../lib/api';
import { assetUrl } from '../lib/config';
import { CornerFlourishes, PearlDivider } from './DollhouseDecor';
import { useFeedback } from './FeedbackProvider';
import { ImageLightbox } from './ImageLightbox';
import { LaceDivider } from './LaceDivider';
import { HeartBurst } from './MotionEffects';
import { MotionSheetModal } from './MotionOverlay';

interface CoordDetailModalProps {
  coord: CoordEntry;
  ownerNickname: string;
  readOnlyPublic?: boolean;
  onClose: () => void;
  onUpdated?: (coord: CoordEntry) => void;
  onDeleted?: (coordId: number) => void;
}

export function CoordDetailModal({
  coord: initialCoord,
  ownerNickname,
  readOnlyPublic = false,
  onClose,
  onUpdated,
  onDeleted,
}: CoordDetailModalProps) {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const { motionOn } = useMotion();
  const isOwner = Boolean(user && user.id === initialCoord.user_id);

  const [coord, setCoord] = useState<CoordEntry>(initialCoord);
  const [activePhoto, setActivePhoto] = useState(0);
  const [comments, setComments] = useState<CoordComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    parentId: number;
    userId: number;
    nickname: string;
  } | null>(null);
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const [likePop, setLikePop] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  useEffect(() => {
    setCoord(initialCoord);
    setActivePhoto(0);
    let cancelled = false;
    let delayTimer: number | null = null;
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    api
      .getCoordDetail(initialCoord.id)
      .then((res) => {
        if (cancelled) return;
        const apply = () => {
          if (cancelled) return;
          setCoord(res.coord);
          setComments(res.comments);
        };
        const elapsed =
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
        const waitMs = Math.max(0, 380 - elapsed);
        if (waitMs > 0) {
          delayTimer = window.setTimeout(apply, waitMs);
        } else {
          apply();
        }
      })
      .catch(() => {
        // Fallback silently with initialCoord
      });
    return () => {
      cancelled = true;
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
      }
    };
  }, [initialCoord]);

  const handleLike = async () => {
    if (!user) {
      setNotice('登录后即可点赞喜欢');
      return;
    }
    try {
      const res = await api.toggleCoordLike(coord.id);
      const updated = { ...coord, liked_by_me: res.liked, like_count: res.like_count };
      setCoord(updated);
      onUpdated?.(updated);
      if (res.liked && motionOn) {
        setLikePop(false);
        window.requestAnimationFrame(() => setLikePop(true));
        setBurstKey((prev) => prev + 1);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user) return;
    setBusy(true);
    setNotice('');
    try {
      const res = await api.addCoordComment(
        coord.id,
        commentText.trim(),
        replyTarget
          ? { parent_id: replyTarget.parentId, reply_to_user_id: replyTarget.userId }
          : undefined,
      );
      setComments((prev) => [...prev, res.comment]);
      const updated = { ...coord, comment_count: coord.comment_count + 1 };
      setCoord(updated);
      onUpdated?.(updated);
      setCommentText('');
      setReplyTarget(null);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '评论发送失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await api.deleteCoordComment(coord.id, commentId);
      let removedCount = 0;
      setComments((prev) => {
        const next = prev.filter((c) => c.id !== commentId && c.parent_id !== commentId);
        removedCount = Math.max(1, prev.length - next.length);
        return next;
      });
      if (replyTarget?.parentId === commentId) {
        setReplyTarget(null);
      }
      const updated = { ...coord, comment_count: Math.max(0, coord.comment_count - removedCount) };
      setCoord(updated);
      onUpdated?.(updated);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleDeleteCoord = async () => {
    const ok = await confirm({
      title: '删除穿搭记录？',
      message: `确定要删除穿搭「${coord.title}」吗？`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteCoord(coord.id);
      toast('已删除穿搭记录', 'default');
      onDeleted?.(coord.id);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error');
      setBusy(false);
    }
  };

  const commentThreads = useMemo(() => {
    const roots: CoordComment[] = [];
    const byId = new Set(comments.map((c) => c.id));
    const repliesMap = new Map<number, CoordComment[]>();
    for (const c of comments) {
      if (c.parent_id && byId.has(c.parent_id)) {
        const arr = repliesMap.get(c.parent_id) || [];
        arr.push(c);
        repliesMap.set(c.parent_id, arr);
      } else {
        roots.push(c);
      }
    }
    return roots.map((root) => ({ root, replies: repliesMap.get(root.id) || [] }));
  }, [comments]);

  const startReply = (parentId: number, userId: number, nickname: string) => {
    setReplyTarget({ parentId, userId, nickname });
    window.setTimeout(() => commentInputRef.current?.focus(), 20);
  };

  const fallbackCover = coord.items[0]?.thumbnail || '/demo-assets/coord-teaparty.svg';
  const images = coord.photos.length > 0 ? coord.photos : [fallbackCover];

  return (
    <MotionSheetModal
      onClose={onClose}
      zIndexClass="z-50"
      backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
      panelClassName="glass-sheet w-full sm:max-w-4xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 flex flex-col overflow-hidden relative"
      ariaLabel={coord.title}
      disableBackdropClose
    >
      {(dragControls) => (
        <>
          <CornerFlourishes />
          <div
            className="bg-[rgba(255,246,248,0.78)] touch-none sm:touch-auto shrink-0"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              dragControls.start(e);
            }}
          >
            <div className="sm:hidden pt-2 flex justify-center">
              <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
            </div>
            <div className="px-5 sm:px-7 py-3.5 sm:py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Calendar className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="text-sm font-semibold text-[var(--ink-muted)] truncate">
                  {ownerNickname} 的穿搭日记
                </span>
                {coord.is_private && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)]">
                    <Lock className="w-3.5 h-3.5" /> 仅自己可见
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center text-[var(--ink-muted)] cursor-pointer shrink-0 z-20"
                aria-label="关闭穿搭详情"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <LaceDivider />
          </div>

          <div className="overflow-y-auto p-5 sm:p-7 grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left: Photos + Like */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setLightbox({ images, index: activePhoto })}
                title="点击放大查看"
                className="block w-full aspect-square rounded-t-[110px] rounded-b-[22px] overflow-hidden border-2 border-[var(--border-lace)] bg-[var(--bg-cream)] cursor-zoom-in"
              >
                <img
                  src={assetUrl(images[activePhoto] || images[0])}
                  alt={coord.title}
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </button>

              {images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {images.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setActivePhoto(idx)}
                      className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                        activePhoto === idx
                          ? 'border-[var(--accent)]'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={assetUrl(url)} alt="" decoding="async" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleLike}
                  className={`relative inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold border cursor-pointer transition-all active:scale-95 ${
                    coord.liked_by_me
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                      : 'bg-[var(--surface-soft)] text-[var(--ink)] border-[var(--border-lace)] hover:bg-[var(--surface-blush)]'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${coord.liked_by_me ? 'fill-current' : ''} ${likePop ? 'heart-pop' : ''}`}
                    onAnimationEnd={() => setLikePop(false)}
                  />
                  <span className="tabular-nums">{coord.like_count}</span>
                  {motionOn && <HeartBurst key={burstKey} burstKey={burstKey} />}
                </button>

                {isOwner && (
                  <button
                    type="button"
                    onClick={handleDeleteCoord}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold text-[#B83B5E] hover:bg-[#FFF0F3] border border-[#F3D0DA] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    删除穿搭
                  </button>
                )}
              </div>
            </div>

            {/* Right: Info & Threaded Comments */}
            <div className="space-y-5">
              {notice && (
                <div className="px-4 py-2.5 rounded-xl bg-[var(--surface-blush)] border border-[var(--border-lace)] text-sm text-[var(--ink)]">
                  {notice}
                </div>
              )}

              <div>
                <div className="text-xs text-[var(--ink-muted)] tabular-nums flex items-center gap-1.5">
                  <span>{coord.worn_date}</span>
                  {coord.occasion && <span>· {coord.occasion}</span>}
                </div>
                <h3 className="font-display text-2xl font-bold text-[var(--ink)] leading-snug mt-1">
                  {coord.title}
                </h3>
              </div>

              {coord.notes && (
                <div className="text-sm leading-relaxed text-[var(--ink)] bg-[#FFFDFC] p-3.5 rounded-2xl border border-[var(--border-lace)] whitespace-pre-wrap break-words">
                  {coord.notes}
                </div>
              )}

              {coord.items.length > 0 && (
                <div>
                  <div className="text-sm font-semibold mb-2">搭配单品（{coord.items.length}）</div>
                  <div className="flex flex-wrap gap-2">
                    {coord.items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center gap-1.5 pr-3 py-1 pl-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs"
                      >
                        <img
                          src={assetUrl(it.thumbnail || '/demo-assets/strawberry-jsk.svg')}
                          alt=""
                          className="w-6 h-6 rounded-full object-cover"
                        />
                        <span className="max-w-[140px] truncate">{it.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Comments & Replies */}
              <div className="pt-1 space-y-3">
                <PearlDivider />
                <div className="flex items-center gap-1.5 text-sm font-semibold mb-3">
                  <MessageCircleHeart className="w-4 h-4 text-[var(--accent)]" />
                  <span>留言（{comments.length}）</span>
                </div>

                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {commentThreads.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)]">暂无留言，来夸夸这套穿搭吧~</p>
                  ) : (
                    commentThreads.map(({ root, replies }) => (
                      <div
                        key={root.id}
                        className="p-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-sm space-y-2"
                      >
                        <div className="flex items-start gap-2">
                          {root.author_avatar ? (
                            <img
                              src={assetUrl(root.author_avatar)}
                              alt={root.author_nickname}
                              className="w-6 h-6 rounded-full object-cover border border-[var(--border-lace)] bg-white shrink-0 mt-0.5"
                            />
                          ) : (
                            <span className="w-6 h-6 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {(root.author_nickname || '？').slice(0, 1)}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-xs text-[var(--accent-hover)] truncate">
                                {root.author_nickname}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                {user && !readOnlyPublic && (
                                  <button
                                    type="button"
                                    onClick={() => startReply(root.id, root.user_id, root.author_nickname)}
                                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-white/90 border border-[var(--border-lace)] text-xs text-[var(--accent-hover)] font-medium hover:bg-[var(--surface-blush)] cursor-pointer transition-colors"
                                  >
                                    <Reply className="w-3 h-3" />
                                    回复
                                  </button>
                                )}
                                {(isOwner || user?.id === root.user_id) && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteComment(root.id)}
                                    className="text-xs text-[var(--ink-muted)] hover:text-[#B83B5E] cursor-pointer"
                                  >
                                    删除
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="mt-0.5 text-[var(--ink)] break-words">{root.content}</p>
                          </div>
                        </div>

                        {replies.length > 0 && (
                          <div className="pl-3 ml-2 border-l-2 border-[var(--border-lace)] space-y-2">
                            {replies.map((rep) => (
                              <div key={rep.id} className="flex items-start gap-2 text-xs">
                                {rep.author_avatar ? (
                                  <img
                                    src={assetUrl(rep.author_avatar)}
                                    alt={rep.author_nickname}
                                    className="w-5 h-5 rounded-full object-cover border border-[var(--border-lace)] bg-white shrink-0 mt-0.5"
                                  />
                                ) : (
                                  <span className="w-5 h-5 rounded-full bg-white text-[var(--accent-hover)] text-[10px] font-bold flex items-center justify-center border border-[var(--border-lace)] shrink-0 mt-0.5">
                                    {(rep.author_nickname || '？').slice(0, 1)}
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                                      <span className="font-semibold text-[var(--ink)] truncate">
                                        {rep.author_nickname}
                                      </span>
                                      {rep.reply_to_nickname && (
                                        <span className="text-[var(--ink-muted)]">
                                          回复{' '}
                                          <span className="text-[var(--accent-hover)] font-medium">
                                            @{rep.reply_to_nickname}
                                          </span>
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      {user && !readOnlyPublic && (
                                        <button
                                          type="button"
                                          onClick={() => startReply(root.id, rep.user_id, rep.author_nickname)}
                                          className="px-2 py-0.5 rounded-full bg-white/90 border border-[var(--border-lace)] text-[11px] text-[var(--accent-hover)] font-medium hover:bg-[var(--surface-blush)] cursor-pointer transition-colors"
                                        >
                                          回复
                                        </button>
                                      )}
                                      {(isOwner || user?.id === rep.user_id) && (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteComment(rep.id)}
                                          className="text-[11px] text-[var(--ink-muted)] hover:text-[#B83B5E] cursor-pointer"
                                        >
                                          删除
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <p className="mt-0.5 text-[13px] text-[var(--ink)] break-words">{rep.content}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {user && !readOnlyPublic && (
                  <form onSubmit={handleAddComment} className="mt-3 space-y-2">
                    {replyTarget && (
                      <div className="flex items-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] text-xs font-medium">
                          回复 @{replyTarget.nickname}
                          <button
                            type="button"
                            onClick={() => setReplyTarget(null)}
                            className="ml-0.5 hover:text-[#B83B5E] cursor-pointer"
                            aria-label="取消回复"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        ref={commentInputRef}
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder={replyTarget ? `回复 @${replyTarget.nickname}...` : '写一条留言...'}
                        maxLength={300}
                        className="flex-1 px-3.5 py-2 rounded-full border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busy || !commentText.trim()}
                        className="btn-primary px-4 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-50"
                      >
                        发送
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>

          <AnimatePresence>
            {lightbox && (
              <ImageLightbox
                images={lightbox.images}
                initialIndex={lightbox.index}
                onClose={() => setLightbox(null)}
              />
            )}
          </AnimatePresence>
        </>
      )}
    </MotionSheetModal>
  );
}

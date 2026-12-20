import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  BookmarkPlus,
  CheckCircle2,
  Download,
  Edit3,
  Heart,
  Lock,
  MessageCircleHeart,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMotion } from '../context/MotionContext';
import { CornerFlourishes, PearlDivider } from './DollhouseDecor';
import { useFeedback } from './FeedbackProvider';
import { ImageLightbox } from './ImageLightbox';
import { LaceDivider } from './LaceDivider';
import { HeartBurst } from './MotionEffects';
import { MotionDialogModal, MotionSheetModal } from './MotionOverlay';
import { api, type ItemComment, type WardrobeItem } from '../lib/api';
import { assetUrl } from '../lib/config';
import { hapticLight } from '../lib/haptics';
import { saveDataUrlImage } from '../lib/native';
import {
  CATEGORY_LABEL_MAP,
  COLOR_HEX_MAP,
  STATUS_COLOR_MAP,
  STATUS_LABEL_MAP,
} from '../lib/constants';
import { generateItemPoster } from '../lib/posterGenerator';

interface ItemDetailModalProps {
  item: WardrobeItem;
  ownerNickname: string;
  readOnlyPublic?: boolean;
  onClose: () => void;
  onEdit?: (item: WardrobeItem) => void;
  onDeleted?: (itemId: number) => void;
  onUpdated?: (item: WardrobeItem) => void;
}

export function ItemDetailModal({
  item: initialItem,
  ownerNickname,
  readOnlyPublic = false,
  onClose,
  onEdit,
  onDeleted,
  onUpdated,
}: ItemDetailModalProps) {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const { motionOn, celebrate } = useMotion();
  const isOwner = Boolean(user && user.id === initialItem.user_id);

  const [item, setItem] = useState<WardrobeItem>(initialItem);
  const [activePhoto, setActivePhoto] = useState(0);
  const [comments, setComments] = useState<ItemComment[]>([]);
  const [coords, setCoords] = useState<
    Array<{ id: number; title: string; worn_date: string; occasion: string; photos: string[] }>
  >([]);
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // Poster modal state
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [posterShowPrice, setPosterShowPrice] = useState(!initialItem.price_hidden);
  const [generatingPoster, setGeneratingPoster] = useState(false);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const [likePop, setLikePop] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  useEffect(() => {
    setItem(initialItem);
    setActivePhoto(0);
    let cancelled = false;
    let delayTimer: number | null = null;
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    api
      .getItemDetail(initialItem.id)
      .then((res) => {
        if (cancelled) return;
        const apply = () => {
          if (cancelled) return;
          setItem(res.item);
          setComments(res.comments);
          setCoords(res.coords);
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
        // Fallback silently with initialItem
      });
    return () => {
      cancelled = true;
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
      }
    };
  }, [initialItem]);

  const handleLike = async () => {
    if (!user) {
      setNotice('登录后即可点爱心种草');
      return;
    }
    try {
      const res = await api.toggleLike(item.id);
      const updated = { ...item, liked_by_me: res.liked, like_count: res.like_count };
      setItem(updated);
      onUpdated?.(updated);
      if (res.liked) {
        hapticLight();
        if (motionOn) {
          setLikePop(false);
          window.requestAnimationFrame(() => setLikePop(true));
          setBurstKey((prev) => prev + 1);
        }
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user) return;
    setBusy(true);
    try {
      const res = await api.addComment(item.id, commentText.trim());
      setComments((prev) => [...prev, res.comment]);
      const updated = { ...item, comment_count: item.comment_count + 1 };
      setItem(updated);
      onUpdated?.(updated);
      setCommentText('');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '评论发送失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    try {
      await api.deleteComment(item.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      const updated = { ...item, comment_count: Math.max(0, item.comment_count - 1) };
      setItem(updated);
      onUpdated?.(updated);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleCompleteBalance = async () => {
    setBusy(true);
    try {
      const res = await api.completeBalance(item.id);
      setItem(res.item);
      onUpdated?.(res.item);
      celebrate();
      toast('已转为已拥有');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyWishlist = async () => {
    if (!user) {
      setNotice('登录后即可抄进自己的心愿单');
      return;
    }
    setBusy(true);
    try {
      await api.copyToWishlist(item.id);
      toast('已加入心愿单');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '加入失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async () => {
    const ok = await confirm({
      title: '移除单品？',
      message: `确定要从衣橱中移除「${item.name}」吗？`,
      confirmText: '确认移除',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteItem(item.id);
      toast('已移除单品', 'default');
      onDeleted?.(item.id);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error');
      setBusy(false);
    }
  };

  const handleOpenPoster = async (showPriceVal = posterShowPrice) => {
    setGeneratingPoster(true);
    try {
      const dataUrl = await generateItemPoster(item, ownerNickname, { showPrice: showPriceVal });
      setPosterUrl(dataUrl);
    } finally {
      setGeneratingPoster(false);
    }
  };

  const images = item.images.length > 0 ? item.images : ['/demo-assets/strawberry-jsk.svg'];

  return (
    <MotionSheetModal
      onClose={onClose}
      zIndexClass="z-50"
      backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
      panelClassName="glass-sheet w-full sm:max-w-4xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/78 flex flex-col overflow-hidden relative"
      ariaLabel={item.name}
      disableBackdropClose
    >
      {(dragControls) => (
        <>
          <CornerFlourishes />
          {/* Modal Header */}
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
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: STATUS_COLOR_MAP[item.status] || '#D96B8A' }}
              />
              <span className="text-sm font-semibold text-[var(--ink-muted)] truncate">
                {STATUS_LABEL_MAP[item.status] || item.status} · {ownerNickname} 的衣橱
              </span>
              {item.is_private && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)]">
                  <Lock className="w-3.5 h-3.5" /> 仅自己可见
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center text-[var(--ink-muted)] cursor-pointer shrink-0 z-20"
              aria-label="关闭详情"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <LaceDivider />
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 sm:p-7 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Left: Gallery */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setLightbox({ images, index: activePhoto })}
              title="点击放大查看"
              className="block w-full aspect-square rounded-t-[110px] rounded-b-[22px] overflow-hidden border-2 border-[var(--border-lace)] bg-[var(--bg-cream)] cursor-zoom-in"
            >
              <img
                src={assetUrl(images[activePhoto] || images[0])}
                alt={item.name}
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
                      activePhoto === idx ? 'border-[var(--accent)]' : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img src={assetUrl(url)} alt="" decoding="async" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {/* Action bar under photo */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleLike}
                className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold border cursor-pointer transition-all active:scale-95 ${
                  item.liked_by_me
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                    : 'bg-[var(--surface-soft)] text-[var(--ink)] border-[var(--border-lace)] hover:bg-[var(--surface-blush)]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${item.liked_by_me ? 'fill-current' : ''} ${likePop ? 'heart-pop' : ''}`}
                  onAnimationEnd={() => setLikePop(false)}
                />
                <span className="tabular-nums">{item.like_count}</span>
                {motionOn && <HeartBurst key={burstKey} burstKey={burstKey} />}
              </button>

              <button
                type="button"
                onClick={() => handleOpenPoster(posterShowPrice)}
                disabled={generatingPoster}
                className="btn-soft inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[var(--accent)]" />
                {generatingPoster ? '生成中...' : '生成分享图鉴卡'}
              </button>

              {!isOwner && !readOnlyPublic && user && (
                <button
                  type="button"
                  onClick={handleCopyWishlist}
                  disabled={busy}
                  className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4" />
                  抄进心愿单
                </button>
              )}
            </div>
          </div>

          {/* Right: Info & Comments */}
          <div className="space-y-5">
            {notice && (
              <div className="px-4 py-2.5 rounded-xl bg-[var(--surface-blush)] border border-[var(--border-lace)] text-sm text-[var(--ink)]">
                {notice}
              </div>
            )}

            <div>
              <h3 className="font-display text-2xl font-bold text-[var(--ink)] leading-snug">{item.name}</h3>
              <p className="text-sm text-[var(--ink-muted)] mt-1">
                {item.brand || '未填写品牌'} · {CATEGORY_LABEL_MAP[item.category] || item.category}
              </p>
            </div>

            {/* Metadata table */}
            <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-sm">
              <div>
                <div className="text-xs text-[var(--ink-muted)]">色系</div>
                <div className="font-medium flex items-center gap-1.5 mt-0.5">
                  <span
                    className="w-3 h-3 rounded-full border border-[var(--gold)] inline-block"
                    style={{ backgroundColor: COLOR_HEX_MAP[item.color] || '#F6B5C8' }}
                  />
                  {item.color || '未填'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--ink-muted)]">风格 / 尺码</div>
                <div className="font-medium mt-0.5">
                  {[item.style_tag, item.size].filter(Boolean).join(' · ') || '未填'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--ink-muted)]">价格记录</div>
                <div className="font-semibold tabular-nums mt-0.5 text-[var(--accent-hover)]">
                  {item.price_hidden
                    ? '主人已隐藏价格'
                    : item.total_price !== null
                      ? `¥${item.total_price}`
                      : '未记录'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--ink-muted)]">上身统计</div>
                <div className="font-medium tabular-nums mt-0.5">
                  {item.wear_count} 次
                  {item.cost_per_wear !== null && !item.price_hidden ? `（¥${item.cost_per_wear}/次）` : ''}
                </div>
              </div>

              {!item.price_hidden && item.status === 'preorder' && (
                <>
                  <div>
                    <div className="text-xs text-[var(--ink-muted)]">定金 / 待补尾款</div>
                    <div className="font-medium tabular-nums mt-0.5">
                      ¥{item.deposit_price ?? 0} / ¥{item.balance_price ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--ink-muted)]">尾款截止日期</div>
                    <div className="font-medium tabular-nums mt-0.5">{item.balance_due_date || '待定'}</div>
                  </div>
                </>
              )}

              {(item.channel || item.purchase_date) && (
                <div className="col-span-2 pt-1 border-t border-[var(--border-lace)] flex flex-wrap justify-between gap-2 text-xs text-[var(--ink-muted)]">
                  <span>渠道：{item.channel || '未填'}</span>
                  {item.purchase_date && <span className="tabular-nums">记录日期：{item.purchase_date}</span>}
                </div>
              )}
            </div>

            {item.notes && (
              <div className="text-sm leading-relaxed text-[var(--ink)] bg-[#FFFDFC] p-3.5 rounded-2xl border border-[var(--border-lace)]">
                {item.notes}
              </div>
            )}

            {/* Owner controls */}
            {isOwner && (
              <div className="flex flex-wrap items-center gap-2">
                {item.status === 'preorder' && (
                  <button
                    type="button"
                    onClick={handleCompleteBalance}
                    disabled={busy}
                    className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    补完尾款转已拥有
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEdit?.(item)}
                  className="btn-soft inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  编辑
                </button>
                <button
                  type="button"
                  onClick={handleDeleteItem}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold text-[#B83B5E] hover:bg-[#FFF0F3] border border-[#F3D0DA] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  删除
                </button>
              </div>
            )}

            {/* Linked coords */}
            {coords.length > 0 && (
              <div>
                <div className="text-sm font-semibold mb-2">关联穿搭日记（{coords.length}）</div>
                <div className="space-y-2">
                  {coords.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-lace)]"
                    >
                      {c.photos[0] && (
                        <img
                          src={assetUrl(c.photos[0])}
                          alt={c.title}
                          className="w-11 h-11 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{c.title}</div>
                        <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                          {c.worn_date} {c.occasion ? `· ${c.occasion}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Comments */}
            <div className="pt-1 space-y-3">
              <PearlDivider />
              <div className="flex items-center gap-1.5 text-sm font-semibold mb-3">
                <MessageCircleHeart className="w-4 h-4 text-[var(--accent)]" />
                <span>留言（{comments.length}）</span>
              </div>

              <div className="space-y-2.5 max-h-44 overflow-y-auto pr-1">
                {comments.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">暂无留言</p>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-[var(--accent-hover)]">
                          {c.author_nickname}
                        </span>
                        {(isOwner || user?.id === c.user_id) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(c.id)}
                            className="text-xs text-[var(--ink-muted)] hover:text-[#B83B5E] cursor-pointer"
                          >
                            删除
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[var(--ink)]">{c.content}</p>
                    </div>
                  ))
                )}
              </div>

              {user && !readOnlyPublic && (
                <form onSubmit={handleAddComment} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="写一条留言..."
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
                </form>
              )}
            </div>
          </div>
        </div>
      {/* Poster Preview Sub-Modal */}
      <AnimatePresence>
        {posterUrl && (
          <MotionDialogModal
            onClose={() => setPosterUrl(null)}
            zIndexClass="z-60"
            backdropClassName="bg-[#3D242C]/55 md:backdrop-blur-[2px]"
            panelClassName="glass-dialog rounded-3xl border border-[var(--glass-border)] max-w-md w-full p-5 space-y-4"
            ariaLabel="LOVELO 分享图鉴卡"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold">LOVELO 分享图鉴卡</h4>
              <button
                type="button"
                onClick={() => setPosterUrl(null)}
                className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border border-[var(--border-lace)] bg-[var(--bg-cream)]">
              <img src={posterUrl} alt="LOVELO 分享图鉴卡预览" className="w-full h-auto block" />
            </div>

            {!item.price_hidden && item.total_price !== null && (
              <label className="flex items-center justify-between text-sm px-3 py-2 rounded-xl bg-[var(--surface-soft)] cursor-pointer">
                <span>在卡片中显示入手价格</span>
                <input
                  type="checkbox"
                  checked={posterShowPrice}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPosterShowPrice(checked);
                    handleOpenPoster(checked);
                  }}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPosterUrl(null)}
                className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={() => saveDataUrlImage(posterUrl, `LOVELO-${item.name}.png`)}
                className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-sm font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                保存图片
              </button>
            </div>
          </MotionDialogModal>
        )}
      </AnimatePresence>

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

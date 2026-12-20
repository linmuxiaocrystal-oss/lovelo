import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { m } from 'motion/react';
import {
  Lock,
  MessageCircleHeart,
  Pin,
  PinOff,
  Reply,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, type GuestbookMessage, type GuestbookReply } from '../lib/api';
import { assetUrl } from '../lib/config';
import { IOS_PANEL_FADE } from '../lib/motion';
import { CornerFlourishes, PearlDivider } from './DollhouseDecor';
import { useFeedback } from './FeedbackProvider';

export function formatMessageTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return '刚刚';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    return `${Math.max(1, Math.floor(diffMs / 60_000))} 分钟前`;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `今天 ${timeStr}`;
  const sameYear = d.getFullYear() === now.getFullYear();
  if (sameYear) return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${timeStr}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface ReplyTarget {
  rootId: number;
  userId: number;
  nickname: string;
}

function AvatarThumb({
  avatar,
  nickname,
  size = 'md',
}: {
  avatar: string;
  nickname: string;
  size?: 'sm' | 'md';
}) {
  const cls =
    size === 'sm'
      ? 'w-7 h-7 rounded-full text-xs'
      : 'w-9 h-9 rounded-full text-sm';
  if (avatar) {
    return (
      <img
        src={assetUrl(avatar)}
        alt={nickname}
        className={`${cls} object-cover border border-[var(--border-lace)] bg-white shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${cls} bg-[var(--surface-blush)] text-[var(--accent-hover)] font-display font-bold flex items-center justify-center border border-[var(--border-lace)] shrink-0`}
    >
      {(nickname || '？').slice(0, 1)}
    </div>
  );
}

export function GuestbookBoard({
  ownerId,
  ownerNickname,
  onActivityChange,
}: {
  ownerId: number;
  ownerNickname: string;
  onActivityChange?: () => void;
}) {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const isOwner = Boolean(user && user.id === ownerId);

  const [messages, setMessages] = useState<GuestbookMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [draft, setDraft] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getGuestbook(ownerId);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载留言板失败');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const sortMessages = (list: GuestbookMessage[]) => {
    return [...list].sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      if (a.is_pinned && b.is_pinned) {
        const pa = a.pinned_at || '';
        const pb = b.pinned_at || '';
        if (pa !== pb) return pb.localeCompare(pa);
      }
      if (a.created_at !== b.created_at) return b.created_at.localeCompare(a.created_at);
      return b.id - a.id;
    });
  };

  const handleSubmitRoot = async (e: FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || submitting) return;
    setSubmitting(true);
    try {
      const res = await api.postGuestbookMessage(ownerId, {
        content,
        is_private: isOwner ? false : isPrivate,
      });
      const created = res.message as GuestbookMessage;
      setMessages((prev) => sortMessages([{ ...created, replies: created.replies || [] }, ...prev]));
      setDraft('');
      setIsPrivate(false);
      toast(created.is_private ? '已发送悄悄话' : '留言已发出');
      onActivityChange?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : '发送留言失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReply = async (e: FormEvent, msg: GuestbookMessage) => {
    e.preventDefault();
    if (!replyTarget || replyTarget.rootId !== msg.id) return;
    const content = replyDraft.trim();
    if (!content || replySubmitting) return;
    setReplySubmitting(true);
    try {
      const res = await api.postGuestbookMessage(ownerId, {
        content,
        parent_id: msg.id,
        reply_to_user_id: replyTarget.userId,
      });
      const reply = res.message as GuestbookReply;
      setMessages((prev) =>
        prev.map((mItem) =>
          mItem.id === msg.id
            ? { ...mItem, replies: [...mItem.replies, reply] }
            : mItem,
        ),
      );
      setReplyDraft('');
      setReplyTarget(null);
      toast('回复已发出');
      onActivityChange?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : '发送回复失败', 'error');
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleTogglePin = async (msg: GuestbookMessage) => {
    setBusyId(msg.id);
    try {
      const res = await api.toggleGuestbookPin(msg.id, !msg.is_pinned);
      setMessages((prev) =>
        sortMessages(
          prev.map((mItem) =>
            mItem.id === msg.id
              ? { ...mItem, is_pinned: res.is_pinned, pinned_at: res.pinned_at }
              : mItem,
          ),
        ),
      );
      toast(res.is_pinned ? '已置顶留言' : '已取消置顶');
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (targetId: number, isRoot: boolean, rootId: number) => {
    const ok = await confirm({
      title: isRoot ? '删除这条留言？' : '删除这条回复？',
      message: isRoot ? '删除主留言后，其下的回复也会一并移除。' : '确定要删除这条回复吗？',
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    setBusyId(targetId);
    try {
      await api.deleteGuestbookMessage(targetId);
      if (isRoot) {
        setMessages((prev) => prev.filter((mItem) => mItem.id !== targetId));
        if (replyTarget?.rootId === targetId) {
          setReplyTarget(null);
          setReplyDraft('');
        }
      } else {
        setMessages((prev) =>
          prev.map((mItem) =>
            mItem.id === rootId
              ? { ...mItem, replies: mItem.replies.filter((r) => r.id !== targetId) }
              : mItem,
          ),
        );
      }
      toast('已删除');
      onActivityChange?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openReplyBox = (rootId: number, userId: number, nickname: string) => {
    setReplyTarget({ rootId, userId, nickname });
    setReplyDraft('');
  };

  return (
    <div className="space-y-4">
      {/* Composer */}
      <form onSubmit={handleSubmitRoot} className="dollhouse-card p-4 sm:p-5 space-y-3">
        <CornerFlourishes compact />
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
            <MessageCircleHeart className="w-4 h-4 text-[var(--accent)]" />
            <span>{isOwner ? '在自己的留言板写点什么' : `给 ${ownerNickname} 留句话`}</span>
          </div>
          <span className="text-xs text-[var(--ink-muted)] tabular-nums">{draft.length}/500</span>
        </div>

        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder={
            isOwner
              ? '写一条欢迎语或小公告给来逛衣橱的亲友们...'
              : isPrivate
                ? `写一条悄悄话，仅你和 ${ownerNickname} 可见...`
                : '夸夸裙子、约茶会、或者打个招呼吧~'
          }
          className="w-full px-3.5 py-2.5 rounded-2xl border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white focus:outline-none focus:border-[var(--accent)] text-sm resize-none leading-relaxed"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          {!isOwner ? (
            <button
              type="button"
              onClick={() => setIsPrivate((prev) => !prev)}
              className={`chip-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                isPrivate
                  ? 'bg-[#FFF0F4] border-[var(--accent)] text-[var(--accent-hover)]'
                  : 'bg-white border-[var(--border-lace)] text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              {isPrivate ? '悄悄话 · 仅对方可见' : '设为悄悄话'}
            </button>
          ) : (
            <span className="text-xs text-[var(--ink-muted)]">仅互关亲友可见并可互动</span>
          )}

          <button
            type="submit"
            disabled={submitting || !draft.trim()}
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-55 ml-auto"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? '发送中...' : isPrivate && !isOwner ? '发悄悄话' : '发送留言'}
          </button>
        </div>
      </form>

      {/* Message List */}
      {loading ? (
        <div className="space-y-3">
          <div className="lace-card h-28 animate-pulse bg-[var(--surface-soft)]" />
          <div className="lace-card h-24 animate-pulse bg-[var(--surface-soft)]" />
        </div>
      ) : error ? (
        <div className="lace-card p-6 text-center space-y-2">
          <p className="text-sm text-[#B83B5E]">{error}</p>
          <button
            type="button"
            onClick={loadMessages}
            className="btn-soft px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
          >
            重试
          </button>
        </div>
      ) : messages.length === 0 ? (
        <div className="lace-card p-8 text-center space-y-2">
          <MessageCircleHeart className="w-8 h-8 text-[var(--accent)] mx-auto opacity-80" />
          <p className="font-semibold text-sm">留言板还空空的</p>
          <p className="text-xs text-[var(--ink-muted)]">
            {isOwner ? '等亲友来逛衣橱给你留言吧，也可以先发一条欢迎语~' : '来做第一个给 TA 留言的人吧~'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {messages.map((msg) => {
            const canDeleteRoot = isOwner || user?.id === msg.author_id;
            const isReplyingHere = replyTarget?.rootId === msg.id;
            const isRootByOwner = msg.author_id === ownerId;

            return (
              <m.article
                key={msg.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: IOS_PANEL_FADE }}
                className={`dollhouse-card p-4 sm:p-5 space-y-3 ${
                  msg.is_pinned ? 'bg-[#FFFBF4]' : ''
                }`}
              >
                <CornerFlourishes compact />

                {/* Root header */}
                <div className="flex items-start gap-3">
                  <AvatarThumb avatar={msg.author_avatar} nickname={msg.author_nickname} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-bold text-sm text-[var(--ink)] truncate">
                          {msg.author_nickname}
                        </span>
                        {isRootByOwner && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] text-[10px] font-semibold">
                            主人
                          </span>
                        )}
                        {msg.is_pinned && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FDF3E3] border border-[var(--gold)]/60 text-[#8F6526] text-[10px] font-semibold">
                            <Pin className="w-2.5 h-2.5" /> 置顶
                          </span>
                        )}
                        {msg.is_private && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FFF0F4] border border-[var(--accent)]/35 text-[var(--accent-hover)] text-[10px] font-semibold">
                            <Lock className="w-2.5 h-2.5" /> 悄悄话 · 仅双方可见
                          </span>
                        )}
                        <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                          {formatMessageTime(msg.created_at)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openReplyBox(msg.id, msg.author_id, msg.author_nickname)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[var(--surface-soft)] border border-[var(--border-lace)] text-[var(--accent-hover)] font-medium hover:bg-[var(--surface-blush)] cursor-pointer transition-colors"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          <span>回复</span>
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => handleTogglePin(msg)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs text-[var(--ink-muted)] hover:text-[#8F6526] hover:bg-[#FDF3E3] cursor-pointer transition-colors disabled:opacity-50"
                            title={msg.is_pinned ? '取消置顶' : '置顶'}
                          >
                            {msg.is_pinned ? (
                              <PinOff className="w-3.5 h-3.5" />
                            ) : (
                              <Pin className="w-3.5 h-3.5" />
                            )}
                            <span className="hidden sm:inline">
                              {msg.is_pinned ? '取消置顶' : '置顶'}
                            </span>
                          </button>
                        )}
                        {canDeleteRoot && (
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => handleDelete(msg.id, true, msg.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs text-[var(--ink-muted)] hover:text-[#B83B5E] hover:bg-[#FFF0F3] cursor-pointer transition-colors disabled:opacity-50"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed">
                      {msg.content}
                    </p>
                  </div>
                </div>

                {/* Replies */}
                {msg.replies.length > 0 && (
                  <div className="pl-3 sm:pl-11 space-y-2">
                    <PearlDivider />
                    <div className="space-y-2 rounded-2xl bg-[var(--surface-soft)]/80 border border-[var(--border-lace)] p-2.5 sm:p-3">
                      {msg.replies.map((rep) => {
                        const canDeleteReply = isOwner || user?.id === rep.author_id;
                        const isReplyByOwner = rep.author_id === ownerId;
                        return (
                          <div key={rep.id} className="flex items-start gap-2.5 text-sm">
                            <AvatarThumb
                              avatar={rep.author_avatar}
                              nickname={rep.author_nickname}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-xs">
                                  <span className="font-semibold text-[var(--ink)] truncate">
                                    {rep.author_nickname}
                                  </span>
                                  {isReplyByOwner && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] text-[10px] font-semibold">
                                      主人
                                    </span>
                                  )}
                                  {rep.reply_to_nickname && (
                                    <span className="text-[var(--ink-muted)]">
                                      回复 <span className="font-medium text-[var(--accent-hover)]">@{rep.reply_to_nickname}</span>
                                    </span>
                                  )}
                                  <span className="text-[var(--ink-muted)] tabular-nums">
                                    {formatMessageTime(rep.created_at)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openReplyBox(msg.id, rep.author_id, rep.author_nickname)}
                                    className="px-2 py-0.5 rounded-full text-[11px] bg-white/90 border border-[var(--border-lace)] text-[var(--accent-hover)] font-medium hover:bg-[var(--surface-blush)] cursor-pointer transition-colors"
                                  >
                                    回复
                                  </button>
                                  {canDeleteReply && (
                                    <button
                                      type="button"
                                      disabled={busyId === rep.id}
                                      onClick={() => handleDelete(rep.id, false, msg.id)}
                                      className="px-1.5 py-0.5 rounded-full text-[11px] text-[var(--ink-muted)] hover:text-[#B83B5E] hover:bg-white cursor-pointer disabled:opacity-50"
                                    >
                                      删除
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="mt-0.5 text-[13px] text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed">
                                {rep.content}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Inline Reply Composer */}
                {isReplyingHere && replyTarget && (
                  <form
                    onSubmit={(e) => handleSubmitReply(e, msg)}
                    className="pl-2 sm:pl-11 space-y-2 pt-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-medium">
                        回复 @{replyTarget.nickname}
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTarget(null);
                            setReplyDraft('');
                          }}
                          className="ml-0.5 hover:text-[#B83B5E] cursor-pointer"
                          aria-label="取消回复"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                      {msg.is_private && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-hover)]">
                          <Lock className="w-3 h-3" /> 悄悄话回复仍仅双方可见
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        maxLength={500}
                        autoFocus
                        placeholder={`回复 @${replyTarget.nickname}...`}
                        className="flex-1 px-3.5 py-2 rounded-full border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white focus:outline-none focus:border-[var(--accent)] text-sm"
                      />
                      <button
                        type="submit"
                        disabled={replySubmitting || !replyDraft.trim()}
                        className="btn-primary px-4 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-55 shrink-0"
                      >
                        {replySubmitting ? '发送中...' : '发送'}
                      </button>
                    </div>
                  </form>
                )}
              </m.article>
            );
          })}
        </div>
      )}
    </div>
  );
}

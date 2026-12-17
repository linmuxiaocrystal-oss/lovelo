import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCheck,
  MailOpen,
  MessageCircleHeart,
  MessageSquarePlus,
  Reply,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { LaceDivider } from '../components/LaceDivider';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import {
  api,
  type FeedbackCategory,
  type FeedbackMessage,
  type FeedbackStatus,
} from '../lib/api';
import { assetUrl } from '../lib/config';

const CATEGORY_OPTIONS: Array<{ value: FeedbackCategory; label: string }> = [
  { value: 'suggestion', label: '功能建议' },
  { value: 'bug', label: '问题反馈' },
  { value: 'catalog', label: '图鉴补充' },
  { value: 'other', label: '其他' },
];

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  suggestion: '功能建议',
  bug: '问题反馈',
  catalog: '图鉴补充',
  other: '其他',
};

const STATUS_META: Record<FeedbackStatus, { label: string; badgeClass: string }> = {
  unread: {
    label: '待查看',
    badgeClass: 'bg-[#FFF0F4] text-[#C94D72] border-[#F3C9D6]',
  },
  read: {
    label: '已读',
    badgeClass: 'bg-[#FDF7F2] text-[#8E6D5F] border-[#EAD6C7]',
  },
  replied: {
    label: '已回复',
    badgeClass: 'bg-[#F0FAF4] text-[#2F7D56] border-[#BFE4CE]',
  },
};

function formatDateTime(iso: string | null) {
  if (!iso) return '';
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function FeedbackPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [messages, setMessages] = useState<FeedbackMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filterStatus, setFilterStatus] = useState<FeedbackStatus | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Composer state
  const [category, setCategory] = useState<FeedbackCategory>('suggestion');
  const [content, setContent] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showAdminComposer, setShowAdminComposer] = useState(false);

  // Admin reply & busy state
  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listFeedback(isAdmin ? filterStatus : undefined);
      setMessages(res.messages);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载留言失败');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, isAdmin]);

  useEffect(() => {
    if (user) {
      loadMessages();
    }
  }, [user, loadMessages]);

  if (!user) return null;

  const handleSubmitFeedback = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (content.trim().length < 2) {
      setError('请至少填写 2 个字');
      return;
    }
    setSubmitting(true);
    try {
      await api.createFeedback({
        category,
        content: content.trim(),
        contact: contact.trim(),
      });
      setContent('');
      setContact('');
      setShowAdminComposer(false);
      setNotice('已发送留言');
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送留言失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (msg: FeedbackMessage, nextStatus: FeedbackStatus) => {
    setBusyId(msg.id);
    setError('');
    setNotice('');
    try {
      const res = await api.updateFeedback(msg.id, { status: nextStatus });
      setUnreadCount(res.unreadCount);
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新留言状态失败');
    } finally {
      setBusyId(null);
    }
  };

  const openReplyBox = (msg: FeedbackMessage) => {
    if (replyingId === msg.id) {
      setReplyingId(null);
      setReplyDraft('');
      return;
    }
    setReplyingId(msg.id);
    setReplyDraft(msg.admin_reply || '');
  };

  const handleSendReply = async (e: FormEvent, msg: FeedbackMessage) => {
    e.preventDefault();
    if (!replyDraft.trim()) {
      setError('请先填写回复内容');
      return;
    }
    setBusyId(msg.id);
    setError('');
    setNotice('');
    try {
      const res = await api.updateFeedback(msg.id, {
        status: 'replied',
        adminReply: replyDraft.trim(),
      });
      setUnreadCount(res.unreadCount);
      setReplyingId(null);
      setReplyDraft('');
      setNotice(`已回复来自「${msg.author_nickname}」的留言`);
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送回复失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (msg: FeedbackMessage) => {
    if (!window.confirm('确定删除这条留言吗？删除后无法恢复。')) return;
    setBusyId(msg.id);
    setError('');
    setNotice('');
    try {
      await api.deleteFeedback(msg.id);
      if (replyingId === msg.id) {
        setReplyingId(null);
        setReplyDraft('');
      }
      setNotice('已删除留言');
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除留言失败');
    } finally {
      setBusyId(null);
    }
  };

  const renderComposerForm = () => (
    <form onSubmit={handleSubmitFeedback} className="space-y-4">
      <div>
        <div className="text-xs font-semibold text-[var(--ink-muted)] mb-2">留言类型</div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_OPTIONS.map((opt) => {
            const active = category === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setCategory(opt.value)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                    : 'bg-[var(--surface-soft)] text-[var(--ink-muted)] border-[var(--border)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
          留言内容 *
        </label>
        <textarea
          rows={4}
          maxLength={2000}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="输入建议、问题或想补充的款式"
          className="w-full rounded-2xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-[var(--ink)] placeholder:text-[#B89CA6] focus:outline-none focus:border-[var(--accent)] resize-y"
        />
        <div className="text-right text-[11px] text-[var(--ink-muted)] mt-1">
          {content.length} / 2000
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1.5">
          联系方式（选填）
        </label>
        <input
          type="text"
          maxLength={120}
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="QQ / 微信 / 邮箱"
          className="w-full rounded-2xl border border-[var(--border)] bg-white px-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[#B89CA6] focus:outline-none focus:border-[var(--accent)]"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowAdminComposer(false)}
            className="px-4 py-2.5 rounded-full text-sm font-semibold text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
          >
            收起
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-sm transition-colors disabled:opacity-60"
        >
          <Send className="w-4 h-4" />
          {submitting ? '发送中...' : '发送留言'}
        </button>
      </div>
    </form>
  );

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        {/* Top header card */}
        <section className="dollhouse-card p-6 sm:p-7 relative">
          <CornerFlourishes />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <MessageCircleHeart className="w-6 h-6" />
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)] tracking-tight">
                  {isAdmin ? '开发者留言箱' : '向开发者留言'}
                </h1>
                {isAdmin && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFF0F4] text-[#C94D72] border border-[#F3C9D6]">
                    {unreadCount > 0 ? `${unreadCount} 条未读` : '暂无未读'}
                  </span>
                )}
              </div>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminComposer((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[var(--surface-soft)] text-[var(--ink)] border border-[var(--border)] hover:bg-[var(--surface-blush)] transition-colors"
              >
                <MessageSquarePlus className="w-4 h-4 text-[var(--accent)]" />
                {showAdminComposer ? '收起备忘留言' : '写一条备忘'}
              </button>
            )}
          </div>

          {(!isAdmin || showAdminComposer) && (
            <>
              <LaceDivider className="my-5" />
              {renderComposerForm()}
            </>
          )}
        </section>

        {error && (
          <div className="rounded-2xl bg-[#FFF0F3] border border-[#F4C2CE] px-4 py-3 text-sm text-[#B83B5E]">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-2xl bg-[#F2FAF5] border border-[#BFE4CE] px-4 py-3 text-sm text-[#2F7D56]">
            {notice}
          </div>
        )}

        {/* Admin Filter Tabs */}
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'all', label: '全部留言' },
                { key: 'unread', label: `待查看 (${unreadCount})` },
                { key: 'read', label: '已读' },
                { key: 'replied', label: '已回复' },
              ] as const
            ).map((tab) => {
              const active = filterStatus === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterStatus(tab.key)}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold border transition-colors ${
                    active
                      ? 'bg-[var(--accent)] text-white border-[var(--accent)] shadow-sm'
                      : 'bg-white text-[var(--ink-muted)] border-[var(--border)] hover:text-[var(--ink)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Messages list */}
        <section className="space-y-3">
          {!isAdmin && (
            <h2 className="font-display text-xl font-bold text-[var(--ink)] px-1 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--accent)]" />
              我的留言记录 ({messages.length})
            </h2>
          )}

          {loading ? (
            <div className="lace-card p-8 text-center text-sm text-[var(--ink-muted)]">
              加载中...
            </div>
          ) : messages.length === 0 ? (
            <div className="lace-card p-8 text-center text-sm text-[var(--ink-muted)]">
              {isAdmin ? '暂无留言' : '暂无留言记录'}
            </div>
          ) : (
            messages.map((msg) => {
              const statusMeta = STATUS_META[msg.status] ?? STATUS_META.unread;
              const categoryLabel = CATEGORY_LABELS[msg.category] ?? msg.category;
              const isBusy = busyId === msg.id;

              return (
                <article
                  key={msg.id}
                  className={`lace-card p-5 space-y-3 ${
                    isAdmin && msg.status === 'unread' ? 'ring-1 ring-[#F0B8C9]' : ''
                  }`}
                >
                  {/* Meta header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isAdmin && (
                        <img
                          src={assetUrl(msg.author_avatar_url)}
                          alt={msg.author_nickname}
                          className="w-9 h-9 rounded-2xl object-cover border border-[#F2D5DF] bg-[#FFF5F8] shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        {isAdmin && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm text-[var(--ink)]">
                              {msg.author_nickname}
                            </span>
                            <span className="text-xs text-[var(--ink-muted)]">
                              @{msg.author_username} · {msg.author_friend_code}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-blush)] text-[var(--accent)]">
                            {categoryLabel}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span className="text-xs text-[var(--ink-muted)]">
                            {formatDateTime(msg.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(msg)}
                      title="删除留言"
                      className="p-2 rounded-full text-[var(--ink-muted)] hover:text-[#C44569] hover:bg-[#FFF0F4] transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Body */}
                  <p className="text-sm leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words">
                    {msg.content}
                  </p>

                  {msg.contact && (
                    <div className="text-xs text-[var(--ink-muted)] bg-[var(--surface-soft)] rounded-xl px-3 py-1.5 inline-block">
                      联系方式：{msg.contact}
                    </div>
                  )}

                  {/* Admin reply block */}
                  {msg.admin_reply && (
                    <div className="rounded-2xl bg-[#FFF6F8] border border-[#F3D8E1] px-4 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--accent)]">
                        <span>
                          开发者回复{msg.replied_by_nickname ? ` · ${msg.replied_by_nickname}` : ''}
                        </span>
                        {msg.replied_at && (
                          <span className="font-normal text-[var(--ink-muted)]">
                            {formatDateTime(msg.replied_at)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[var(--ink)] whitespace-pre-wrap break-words">
                        {msg.admin_reply}
                      </p>
                    </div>
                  )}

                  {/* Admin controls */}
                  {isAdmin && (
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      {msg.status === 'unread' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(msg, 'read')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--surface-soft)] text-[var(--ink)] border border-[var(--border)] hover:bg-[var(--surface-blush)] transition-colors disabled:opacity-50"
                        >
                          <CheckCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                          标为已读
                        </button>
                      ) : msg.status === 'read' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(msg, 'unread')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--surface-soft)] text-[var(--ink-muted)] border border-[var(--border)] hover:text-[var(--ink)] transition-colors disabled:opacity-50"
                        >
                          <MailOpen className="w-3.5 h-3.5" />
                          标为未读
                        </button>
                      ) : null}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openReplyBox(msg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FFF2F5] text-[var(--accent)] border border-[#F2CAD7] hover:bg-[#FFE6ED] transition-colors disabled:opacity-50"
                      >
                        <Reply className="w-3.5 h-3.5" />
                        {msg.admin_reply ? '修改回复' : '回复留言'}
                      </button>
                    </div>
                  )}

                  {isAdmin && replyingId === msg.id && (
                    <form
                      onSubmit={(e) => handleSendReply(e, msg)}
                      className="pt-2 space-y-2.5 border-t border-[#F5DFE6]"
                    >
                      <textarea
                        rows={3}
                        maxLength={2000}
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="写下给用户的回复..."
                        className="w-full rounded-2xl border border-[var(--border)] bg-white px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[#B89CA6] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingId(null);
                            setReplyDraft('');
                          }}
                          className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          发送回复
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
    </Layout>
  );
}

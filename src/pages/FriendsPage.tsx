import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { m } from 'motion/react';
import {
  Bell,
  Check,
  CheckCheck,
  Copy,
  HeartHandshake,
  Lock,
  MessageCircleHeart,
  RefreshCw,
  Reply,
  Send,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { CornerFlourishes, PearlDivider } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { GuestbookBoard, formatMessageTime } from '../components/GuestbookBoard';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import {
  api,
  type FriendEntry,
  type FriendRequestEntry,
  type SocialNotification,
} from '../lib/api';
import { assetUrl } from '../lib/config';
import { IOS_PANEL_FADE, IOS_SPRING_PILL } from '../lib/motion';

type FriendsTab = 'friends' | 'guestbook' | 'inbox';

function describeNotification(n: SocialNotification, myId?: number): string {
  const isMyBoard = myId !== undefined && n.target_owner_id === myId;
  switch (n.kind) {
    case 'guestbook_new':
      return n.is_private ? '给你发了一条悄悄话' : '在你的留言板留了言';
    case 'guestbook_reply':
      return isMyBoard ? '回复了你留言板上的留言' : `在 ${n.target_owner_nickname} 的留言板回复了你`;
    case 'item_comment':
      return `评论了你的单品「${n.item_name || '单品'}」`;
    case 'item_comment_reply':
      return `在「${n.item_name || '单品'}」回复了你`;
    case 'coord_comment':
      return `评论了你的穿搭「${n.coord_title || '穿搭日记'}」`;
    case 'coord_comment_reply':
      return `在穿搭「${n.coord_title || '穿搭日记'}」回复了你`;
    default:
      return '给你发来了新消息';
  }
}

export function FriendsPage() {
  const { user } = useAuth();
  const { unreadMessages, pendingRequests, refreshUnread } = useSocial();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const [tab, setTab] = useState<FriendsTab>(
    rawTab === 'guestbook' || rawTab === 'inbox' ? rawTab : 'friends',
  );

  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestEntry[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Inbox state
  const [notifications, setNotifications] = useState<SocialNotification[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [quickReplyId, setQuickReplyId] = useState<number | null>(null);
  const [quickReplyDraft, setQuickReplyDraft] = useState('');
  const [quickReplyBusy, setQuickReplyBusy] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'friends' || t === 'guestbook' || t === 'inbox') {
      setTab(t);
    }
  }, [searchParams]);

  const switchTab = (nextTab: FriendsTab) => {
    setTab(nextTab);
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'friends') {
      next.delete('tab');
    } else {
      next.set('tab', nextTab);
    }
    setSearchParams(next, { replace: true });
  };

  const loadFriends = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listFriends();
      setFriends(res.friends);
      setIncoming(res.incomingRequests);
      setOutgoing(res.outgoingRequests);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    setInboxLoading(true);
    try {
      const res = await api.listNotifications(50);
      setNotifications(res.notifications);
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载消息失败', 'error');
    } finally {
      setInboxLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    if (tab === 'inbox') {
      loadNotifications();
    }
  }, [tab, loadNotifications]);

  const handleCopyCode = async () => {
    if (!user?.friend_code) return;
    await navigator.clipboard.writeText(user.friend_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSendRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.sendFriendRequest(query.trim());
      setNotice(res.message);
      setQuery('');
      await loadFriends();
      await refreshUnread();
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送申请失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (id: number, action: 'accept' | 'decline') => {
    await api.respondFriendRequest(id, action);
    await loadFriends();
    await refreshUnread();
  };

  const handleRemove = async (id: number, nickname: string) => {
    if (!window.confirm(`确定解除与「${nickname}」的亲友关系或撤回申请吗？`)) return;
    await api.removeFriend(id);
    await loadFriends();
    await refreshUnread();
  };

  const markReadLocally = async (notif: SocialNotification) => {
    if (notif.is_read) return;
    try {
      await api.markNotificationRead(notif.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n)),
      );
      await refreshUnread();
    } catch {
      // Ignore silently on navigation
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      await refreshUnread();
      toast('已全部标为已读');
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleJumpToSource = async (notif: SocialNotification) => {
    await markReadLocally(notif);
    if (notif.kind === 'guestbook_new' || notif.kind === 'guestbook_reply') {
      if (user && notif.target_owner_id === user.id) {
        switchTab('guestbook');
      } else {
        navigate(`/friends/${notif.target_owner_id}?tab=guestbook`);
      }
      return;
    }
    if (notif.kind === 'coord_comment' || notif.kind === 'coord_comment_reply') {
      if (notif.coord_id) {
        if (user && notif.target_owner_id === user.id) {
          navigate(`/coords?coord=${notif.coord_id}`);
        } else {
          navigate(`/friends/${notif.target_owner_id}?tab=coords&coord=${notif.coord_id}`);
        }
      }
      return;
    }
    if (notif.item_id) {
      if (user && notif.target_owner_id === user.id) {
        navigate(`/?item=${notif.item_id}`);
      } else {
        navigate(`/friends/${notif.target_owner_id}?item=${notif.item_id}`);
      }
    }
  };

  const handleQuickReplySubmit = async (e: FormEvent, notif: SocialNotification) => {
    e.preventDefault();
    const content = quickReplyDraft.trim();
    if (!content || quickReplyBusy) return;
    setQuickReplyBusy(true);
    try {
      if (notif.kind === 'guestbook_new' || notif.kind === 'guestbook_reply') {
        await api.postGuestbookMessage(notif.target_owner_id, {
          content,
          parent_id: notif.guestbook_root_id || notif.guestbook_id,
          reply_to_user_id: notif.actor_id,
        });
      } else if (notif.kind === 'coord_comment' || notif.kind === 'coord_comment_reply') {
        if (!notif.coord_id) throw new Error('无法定位要回复的穿搭日记');
        await api.addCoordComment(notif.coord_id, content, {
          parent_id: notif.coord_comment_id,
          reply_to_user_id: notif.actor_id,
        });
      } else if (notif.item_id) {
        await api.addComment(notif.item_id, content, {
          parent_id: notif.item_comment_id,
          reply_to_user_id: notif.actor_id,
        });
      } else {
        throw new Error('无法定位要回复的目标');
      }
      await api.markNotificationRead(notif.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n)),
      );
      setQuickReplyId(null);
      setQuickReplyDraft('');
      await refreshUnread();
      toast('已发送回复');
    } catch (err) {
      toast(err instanceof Error ? err.message : '发送回复失败', 'error');
    } finally {
      setQuickReplyBusy(false);
    }
  };

  const hasUnreadInList = notifications.some((n) => !n.is_read) || unreadMessages > 0;

  return (
    <Layout>
      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-3">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
              亲友
            </h1>

            <div className="inline-flex p-1 rounded-full bg-white/90 border border-[var(--border-lace)] max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => switchTab('friends')}
                className={`chip-press relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                  tab === 'friends' ? 'text-white' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tab === 'friends' && (
                  <m.span
                    layoutId="friends-page-tab-pill"
                    transition={IOS_SPRING_PILL}
                    className="absolute inset-0 rounded-full glass-accent-pill"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <span>亲友圈</span>
                  {pendingRequests > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                        tab === 'friends'
                          ? 'bg-white text-[var(--accent-hover)]'
                          : 'bg-[var(--accent)] text-white'
                      }`}
                    >
                      {pendingRequests}
                    </span>
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('guestbook')}
                className={`chip-press relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                  tab === 'guestbook' ? 'text-white' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tab === 'guestbook' && (
                  <m.span
                    layoutId="friends-page-tab-pill"
                    transition={IOS_SPRING_PILL}
                    className="absolute inset-0 rounded-full glass-accent-pill"
                  />
                )}
                <span className="relative z-10">我的留言板</span>
              </button>

              <button
                type="button"
                onClick={() => switchTab('inbox')}
                className={`chip-press relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                  tab === 'inbox' ? 'text-white' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tab === 'inbox' && (
                  <m.span
                    layoutId="friends-page-tab-pill"
                    transition={IOS_SPRING_PILL}
                    className="absolute inset-0 rounded-full glass-accent-pill"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <span>消息提醒</span>
                  {unreadMessages > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                        tab === 'inbox'
                          ? 'bg-white text-[var(--accent-hover)]'
                          : 'bg-[var(--accent)] text-white'
                      }`}
                    >
                      {unreadMessages > 99 ? '99+' : unreadMessages}
                    </span>
                  )}
                </span>
              </button>
            </div>
          </div>

          {user && (
            <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border border-[var(--border-lace)] shadow-xs self-start">
              <div className="text-xs text-[var(--ink-muted)]">我的好友码</div>
              <span className="font-bold text-sm tracking-wide text-[var(--accent-hover)] tabular-nums">
                {user.friend_code}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="btn-soft px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#569B78]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '已复制' : '复制'}
              </button>
            </div>
          )}
        </div>

        <m.div
          key={tab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: IOS_PANEL_FADE }}
          className="space-y-6"
        >
          {tab === 'friends' && (
            <>
              {/* Add Friend Form */}
              <form onSubmit={handleSendRequest} className="lace-card p-4 sm:p-5 space-y-3">
                <label className="block text-sm font-semibold">添加亲友</label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="好友码或用户名"
                    className="flex-1 px-4 py-2.5 rounded-full border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white focus:outline-none focus:border-[var(--accent)] text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy || !query.trim()}
                    className="btn-primary inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    添加亲友
                  </button>
                </div>
                {notice && <p className="text-sm text-[#4F8B6D]">{notice}</p>}
                {error && <p className="text-sm text-[#B83B5E]">{error}</p>}
              </form>

              {/* Incoming Requests */}
              {incoming.length > 0 && (
                <section className="lace-card p-5 bg-[var(--surface-blush)] space-y-3">
                  <h2 className="font-display text-xl font-bold">收到的亲友申请（{incoming.length}）</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {incoming.map((req) => (
                      <div
                        key={req.friendship_id}
                        className="bg-white rounded-2xl p-3.5 border border-[var(--border-lace)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{req.user.nickname}</div>
                          <div className="text-xs text-[var(--ink-muted)]">{req.user.friend_code}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRespond(req.friendship_id, 'accept')}
                            className="btn-primary px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                          >
                            同意
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespond(req.friendship_id, 'decline')}
                            className="btn-soft px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                          >
                            拒绝
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Accepted Friends */}
              <section className="space-y-3">
                <h2 className="font-display text-2xl font-bold">我的亲友们（{friends.length}）</h2>
                {loading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="lace-card h-36 animate-pulse bg-[var(--surface-soft)]" />
                  </div>
                ) : friends.length === 0 ? (
                  <div className="lace-card p-8 text-center space-y-2">
                    <HeartHandshake className="w-8 h-8 text-[var(--accent)] mx-auto" />
                    <p className="font-semibold">还没有添加亲友</p>
                    <p className="text-sm text-[var(--ink-muted)]">
                      分享好友码，或在上方输入对方好友码添加
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {friends.map((f) => (
                      <div key={f.friendship_id} className="dollhouse-card p-5 flex flex-col justify-between gap-4">
                        <CornerFlourishes />
                        <div className="flex items-start gap-3.5">
                          {f.user.avatar_url ? (
                            <img
                              src={assetUrl(f.user.avatar_url)}
                              alt={f.user.nickname}
                              className="w-14 h-14 rounded-2xl object-cover border border-[var(--border-lace)] shrink-0"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent-hover)] font-display text-2xl font-bold flex items-center justify-center shrink-0">
                              {f.user.nickname.slice(0, 1)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-bold text-base truncate">{f.user.nickname}</h3>
                              <button
                                type="button"
                                onClick={() => handleRemove(f.friendship_id, f.user.nickname)}
                                className="text-[var(--ink-muted)] hover:text-[#B83B5E] cursor-pointer"
                                title="解除亲友"
                              >
                                <UserMinus className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="text-xs text-[var(--ink-muted)] tabular-nums mt-0.5">
                              {f.user.friend_code} · 公开单品 {f.public_item_count} 件
                            </div>
                            {f.user.bio && (
                              <p className="text-xs text-[var(--ink-muted)] mt-2 line-clamp-2">{f.user.bio}</p>
                            )}
                          </div>
                        </div>

                        <PearlDivider />
                        <div className="grid grid-cols-2 gap-2">
                          <Link
                            to={`/friends/${f.user.id}`}
                            className="btn-primary text-center py-2 rounded-full text-sm font-semibold"
                          >
                            查看衣橱
                          </Link>
                          <Link
                            to={`/friends/${f.user.id}?tab=guestbook`}
                            className="btn-soft inline-flex items-center justify-center gap-1 py-2 rounded-full text-sm font-semibold"
                          >
                            <MessageCircleHeart className="w-3.5 h-3.5 text-[var(--accent)]" />
                            去留言
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Outgoing Pending */}
              {outgoing.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[var(--ink-muted)]">等待对方通过的申请</h3>
                  <div className="flex flex-wrap gap-2">
                    {outgoing.map((req) => (
                      <div
                        key={req.friendship_id}
                        className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[var(--border-lace)] text-xs"
                      >
                        <span>
                          {req.user.nickname} ({req.user.friend_code})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemove(req.friendship_id, req.user.nickname)}
                          className="text-[var(--ink-muted)] hover:text-[#B83B5E] cursor-pointer"
                          aria-label="撤回申请"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {tab === 'guestbook' && user && (
            <GuestbookBoard
              ownerId={user.id}
              ownerNickname={user.nickname}
              onActivityChange={refreshUnread}
            />
          )}

          {tab === 'inbox' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
                  <Bell className="w-4 h-4 text-[var(--accent)]" />
                  <span>收到的留言与回复</span>
                  {unreadMessages > 0 && (
                    <span className="text-xs text-[var(--accent-hover)] tabular-nums">
                      （{unreadMessages} 条未读）
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      loadNotifications();
                      refreshUnread();
                    }}
                    disabled={inboxLoading}
                    className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
                    刷新
                  </button>
                  {hasUnreadInList && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      disabled={markingAll}
                      className="btn-primary inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      全部标为已读
                    </button>
                  )}
                </div>
              </div>

              {inboxLoading ? (
                <div className="space-y-3">
                  <div className="lace-card h-24 animate-pulse bg-[var(--surface-soft)]" />
                  <div className="lace-card h-24 animate-pulse bg-[var(--surface-soft)]" />
                </div>
              ) : notifications.length === 0 ? (
                <div className="lace-card p-8 text-center space-y-2">
                  <Bell className="w-8 h-8 text-[var(--accent)] mx-auto opacity-80" />
                  <p className="font-semibold text-sm">还没有消息提醒</p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    亲友给你留言、回复或评论单品时，都会集中在这里提醒你~
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {notifications.map((n) => {
                    const isQuickOpen = quickReplyId === n.id;
                    return (
                      <article
                        key={n.id}
                        className={`dollhouse-card p-4 sm:p-5 space-y-3 transition-colors ${
                          !n.is_read ? 'bg-[#FFF7F9]' : ''
                        }`}
                      >
                        <CornerFlourishes compact />
                        <div className="flex items-start gap-3">
                          <div className="relative shrink-0">
                            {n.actor_avatar ? (
                              <img
                                src={assetUrl(n.actor_avatar)}
                                alt={n.actor_nickname}
                                className="w-10 h-10 rounded-full object-cover border border-[var(--border-lace)] bg-white"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-display font-bold flex items-center justify-center border border-[var(--border-lace)]">
                                {(n.actor_nickname || '？').slice(0, 1)}
                              </div>
                            )}
                            {!n.is_read && (
                              <span
                                aria-label="未读"
                                className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--accent)] border-2 border-white"
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-sm leading-snug min-w-0">
                                <span className="font-bold text-[var(--ink)]">{n.actor_nickname}</span>{' '}
                                <span className="text-[var(--ink-muted)]">
                                  {describeNotification(n, user?.id)}
                                </span>
                                {n.is_private && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FFF0F4] border border-[var(--accent)]/35 text-[var(--accent-hover)] text-[10px] font-semibold align-middle">
                                    <Lock className="w-2.5 h-2.5" /> 悄悄话
                                  </span>
                                )}
                              </div>
                              <span className="text-xs text-[var(--ink-muted)] tabular-nums shrink-0">
                                {formatMessageTime(n.created_at)}
                              </span>
                            </div>

                            {n.preview && (
                              <p className="text-sm text-[var(--ink)] bg-white/85 px-3 py-2 rounded-xl border border-[var(--border-lace)] break-words">
                                “{n.preview}”
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isQuickOpen) {
                                    setQuickReplyId(null);
                                    setQuickReplyDraft('');
                                  } else {
                                    setQuickReplyId(n.id);
                                    setQuickReplyDraft('');
                                  }
                                }}
                                className="btn-primary inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                              >
                                <Reply className="w-3 h-3" />
                                快捷回复
                              </button>
                              <button
                                type="button"
                                onClick={() => handleJumpToSource(n)}
                                className="btn-soft inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                              >
                                去查看
                              </button>
                              {!n.is_read && (
                                <button
                                  type="button"
                                  onClick={() => markReadLocally(n)}
                                  className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] px-2 py-1 cursor-pointer"
                                >
                                  标为已读
                                </button>
                              )}
                            </div>
                          </div>

                          {(n.item_thumbnail || n.coord_thumbnail) && (
                            <img
                              src={assetUrl(n.item_thumbnail || n.coord_thumbnail)}
                              alt={n.item_name || n.coord_title || ''}
                              className="w-12 h-12 rounded-xl object-cover border border-[var(--border-lace)] bg-white shrink-0 hidden sm:block"
                            />
                          )}
                        </div>

                        {isQuickOpen && (
                          <form
                            onSubmit={(e) => handleQuickReplySubmit(e, n)}
                            className="pl-2 sm:pl-13 flex gap-2 pt-1"
                          >
                            <input
                              type="text"
                              value={quickReplyDraft}
                              onChange={(e) => setQuickReplyDraft(e.target.value)}
                              maxLength={n.kind.startsWith('guestbook') ? 500 : 300}
                              autoFocus
                              placeholder={`回复 @${n.actor_nickname}...`}
                              className="flex-1 px-3.5 py-2 rounded-full border border-[var(--border-lace)] bg-white focus:outline-none focus:border-[var(--accent)] text-sm"
                            />
                            <button
                              type="submit"
                              disabled={quickReplyBusy || !quickReplyDraft.trim()}
                              className="btn-primary inline-flex items-center gap-1 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-55 shrink-0"
                            >
                              <Send className="w-3 h-3" />
                              {quickReplyBusy ? '发送中...' : '发送'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setQuickReplyId(null);
                                setQuickReplyDraft('');
                              }}
                              className="btn-soft px-2.5 py-2 rounded-full text-xs cursor-pointer shrink-0"
                              aria-label="取消回复"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </m.div>
      </div>
    </Layout>
  );
}

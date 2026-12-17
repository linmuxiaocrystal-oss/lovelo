import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, HeartHandshake, UserMinus, UserPlus, X } from 'lucide-react';
import { CornerFlourishes, PearlDivider } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type FriendEntry, type FriendRequestEntry } from '../lib/api';
import { assetUrl } from '../lib/config';

export function FriendsPage() {
  const { user } = useAuth();
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestEntry[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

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

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送申请失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRespond = async (id: number, action: 'accept' | 'decline') => {
    await api.respondFriendRequest(id, action);
    await loadFriends();
  };

  const handleRemove = async (id: number, nickname: string) => {
    if (!window.confirm(`确定解除与「${nickname}」的亲友关系或撤回申请吗？`)) return;
    await api.removeFriend(id);
    await loadFriends();
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            亲友
          </h1>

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
                  <Link
                    to={`/friends/${f.user.id}`}
                    className="btn-primary text-center py-2 rounded-full text-sm font-semibold"
                  >
                    查看衣橱
                  </Link>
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
      </div>
    </Layout>
  );
}

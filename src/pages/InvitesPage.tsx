import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Copy, KeyRound, Link2 } from 'lucide-react';
import { BowMark } from '../components/BowMark';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type BowTransaction, type InviteCodeRow } from '../lib/api';
import { publicInviteLink } from '../lib/config';

const REASON_LABELS: Record<string, string> = {
  invite_reward: '邀请好友奖励',
  invitee_reward: '受邀注册奖励',
  signup_promo: '限时注册福利赠送',
  admin_adjust: '管理员调整',
  ai_identify: 'AI 识别单品',
};

function formatDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function InvitesPage() {
  const { user, setUser } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [invites, setInvites] = useState<InviteCodeRow[]>([]);
  const [bows, setBows] = useState<number>(user?.bows ?? 0);
  const [transactions, setTransactions] = useState<BowTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  const [newCode, setNewCode] = useState('');
  const [maxUses, setMaxUses] = useState('10');
  const [note, setNote] = useState('');
  const [createdInvite, setCreatedInvite] = useState<InviteCodeRow | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [invRes, bowRes] = await Promise.all([
        api.listMyInvites(isAdmin ? scope : 'mine'),
        api.listBowTransactions(),
      ]);
      setInvites(invRes.invites);
      setBows(bowRes.bows);
      setTransactions(bowRes.transactions);
      if (user.bows !== bowRes.bows) {
        setUser({ ...user, bows: bowRes.bows });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, scope, user, setUser]);

  useEffect(() => {
    loadData();
  }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return null;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await api.createMyInvite({
        code: newCode.trim() || undefined,
        max_uses: Number(maxUses) || 10,
        note: note.trim(),
      });
      setInvites((prev) => [res.invite, ...prev]);
      setCreatedInvite(res.invite);
      setNewCode('');
      setNote('');
      setNotice(`已生成邀请码与专属链接：${res.invite.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成邀请码失败');
    }
  };

  const handleToggle = async (inv: InviteCodeRow) => {
    setError('');
    try {
      const res = await api.toggleMyInvite(inv.code, inv.is_active !== 1);
      setInvites((prev) => prev.map((x) => (x.code === inv.code ? res.invite : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const inviteUrlFor = (code: string) => publicInviteLink(code);

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
          邀请与蝴蝶结
        </h1>

        {/* Bows Summary Card */}
        <section className="dollhouse-card p-5 sm:p-6 bg-[var(--surface-blush)] flex flex-wrap items-center justify-between gap-4">
          <CornerFlourishes />
          <div className="flex items-center gap-3.5">
            <span className="w-12 h-12 rounded-2xl bg-white border border-[var(--gold)] flex items-center justify-center shrink-0">
              <BowMark className="w-7 h-7" />
            </span>
            <div>
              <div className="text-xs text-[var(--ink-muted)]">当前蝴蝶结</div>
              <div className="font-display text-3xl font-bold text-[var(--accent-hover)] tabular-nums">
                {bows} <span className="text-sm font-sans font-semibold text-[var(--ink)]">个</span>
              </div>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
            好友通过你的邀请码注册：你 +5，好友 +2，并自动互加亲友
          </p>
        </section>

        {notice && (
          <div className="px-4 py-3 rounded-2xl bg-[#EEF8F2] border border-[#BEE2CD] text-sm text-[#397354]">
            {notice}
          </div>
        )}
        {error && (
          <div className="px-4 py-3 rounded-2xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
            {error}
          </div>
        )}

        {/* Create Invite Form */}
        <form onSubmit={handleCreate} className="dollhouse-card p-5 sm:p-6 space-y-3">
          <CornerFlourishes />
          <div className="text-sm font-semibold">生成邀请码</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="自定义码（留空随机）"
              className="px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm uppercase"
            />
            <input
              type="number"
              min="1"
              max="500"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="可用次数"
              className="px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm tabular-nums"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="备注（选填）"
              className="px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              生成邀请码与链接
            </button>
          </div>
        </form>

        {createdInvite && (
          <section className="dollhouse-card p-5 sm:p-6 bg-[var(--surface-blush)] space-y-3">
            <CornerFlourishes />
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[var(--accent-hover)]">专属邀请链接已生成</div>
              <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-white border border-[var(--border-lace)] text-[var(--ink)]">
                {createdInvite.code}
              </span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[var(--border-lace)] text-xs font-mono text-[var(--ink)] break-all select-all">
              {inviteUrlFor(createdInvite.code)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--ink-muted)]">
                好友点击链接注册，将自动使用此邀请码
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(`created-code:${createdInvite.code}`, createdInvite.code)}
                  className="btn-soft px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === `created-code:${createdInvite.code}` ? (
                    <Check className="w-3.5 h-3.5 text-[#4F8B6D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === `created-code:${createdInvite.code}` ? '已复制码' : '复制邀请码'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    copyText(`created-link:${createdInvite.code}`, inviteUrlFor(createdInvite.code))
                  }
                  className="btn-primary px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === `created-link:${createdInvite.code}` ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === `created-link:${createdInvite.code}` ? '已复制链接' : '复制邀请链接'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Invites List */}
        <section className="lace-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold">已有邀请码（{invites.length}）</h2>
            {isAdmin && (
              <div className="inline-flex p-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setScope('mine')}
                  className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                    scope === 'mine' ? 'bg-white text-[var(--accent-hover)] shadow-xs' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  我的
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                    scope === 'all' ? 'bg-white text-[var(--accent-hover)] shadow-xs' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  全站
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="h-20 rounded-2xl bg-[var(--surface-soft)] animate-pulse" />
          ) : invites.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">暂无邀请码</p>
          ) : (
            <div className="space-y-2.5">
              {invites.map((inv) => {
                const codeKey = `code:${inv.code}`;
                const linkKey = `link:${inv.code}`;
                return (
                  <div
                    key={inv.code}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold tracking-wide text-[var(--accent-hover)]">{inv.code}</span>
                        <button
                          type="button"
                          onClick={() => copyText(codeKey, inv.code)}
                          className="btn-soft px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === codeKey ? (
                            <Check className="w-3 h-3 text-[#4F8B6D]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedKey === codeKey ? '已复制' : '复制码'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(linkKey, inviteUrlFor(inv.code))}
                          className="btn-soft px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === linkKey ? (
                            <Check className="w-3 h-3 text-[#4F8B6D]" />
                          ) : (
                            <Link2 className="w-3 h-3" />
                          )}
                          {copiedKey === linkKey ? '已复制链接' : '复制链接'}
                        </button>
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                        已用 {inv.used_count} / {inv.max_uses}
                        {isAdmin && scope === 'all' && inv.creator_nickname ? ` · 创建者 ${inv.creator_nickname}` : ''}
                        {inv.note ? ` · ${inv.note}` : ''}
                      </div>
                      {inv.is_active === 1 && (
                        <div className="text-[11px] font-mono text-[var(--ink-muted)]/85 mt-0.5 truncate max-w-full select-all">
                          {inviteUrlFor(inv.code)}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggle(inv)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                        inv.is_active === 1
                          ? 'bg-white border border-[var(--border-lace)] text-[#4F8B6D]'
                          : 'bg-[#F3ECEF] text-[var(--ink-muted)]'
                      }`}
                    >
                      {inv.is_active === 1 ? '启用中' : '已停用'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bow Transactions History */}
        <section className="lace-card p-5 space-y-3">
          <h2 className="font-display text-xl font-bold">蝴蝶结明细</h2>
          {loading ? (
            <div className="h-16 rounded-2xl bg-[var(--surface-soft)] animate-pulse" />
          ) : transactions.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">暂无记录</p>
          ) : (
            <div className="divide-y divide-[#F5DFE6]">
              {transactions.map((tx) => {
                const isGain = tx.delta >= 0;
                return (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--ink)] truncate">
                        {tx.note || REASON_LABELS[tx.reason] || tx.reason}
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
                        {formatDateTime(tx.created_at)} · 余额 {tx.balance_after}
                      </div>
                    </div>
                    <span
                      className={`font-bold tabular-nums shrink-0 ${
                        isGain ? 'text-[#2F7D56]' : 'text-[#C44569]'
                      }`}
                    >
                      {isGain ? `+${tx.delta}` : tx.delta}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}

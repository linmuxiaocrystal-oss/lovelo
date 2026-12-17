import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, Check, Copy, KeyRound, ShieldCheck } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type InviteCodeRow } from '../lib/api';

export function InvitesPage() {
  const { user } = useAuth();
  const [invites, setInvites] = useState<InviteCodeRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [newCode, setNewCode] = useState('');
  const [maxUses, setMaxUses] = useState('10');
  const [note, setNote] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.role !== 'admin') return;
    setLoading(true);
    api
      .listInvites()
      .then((res) => setInvites(res.invites))
      .catch((err) => setError(err instanceof Error ? err.message : '加载邀请码失败'))
      .finally(() => setLoading(false));
  }, [user?.role]);

  if (!user) return null;
  if (user.role !== 'admin') {
    return <Navigate to="/me" replace />;
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await api.createInvite({
        code: newCode.trim() || undefined,
        max_uses: Number(maxUses) || 10,
        note: note.trim(),
      });
      setInvites((prev) => [res.invite, ...prev]);
      setNewCode('');
      setNote('');
      setNotice(`已生成新邀请码：${res.invite.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成邀请码失败');
    }
  };

  const handleToggle = async (inv: InviteCodeRow) => {
    const res = await api.toggleInvite(inv.code, inv.is_active !== 1);
    setInvites((prev) => prev.map((x) => (x.code === inv.code ? res.invite : x)));
  };

  const handleCopy = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
  };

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

        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-7 h-7 text-[var(--accent)] shrink-0" />
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            亲友邀请码
          </h1>
        </div>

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

        <form onSubmit={handleCreate} className="dollhouse-card p-5 sm:p-6 space-y-3">
          <CornerFlourishes />
          <div className="text-sm font-semibold">生成新邀请码</div>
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
              生成邀请码
            </button>
          </div>
        </form>

        <section className="lace-card p-5 space-y-3">
          <h2 className="font-display text-xl font-bold">已有邀请码（{invites.length}）</h2>
          {loading ? (
            <div className="h-20 rounded-2xl bg-[var(--surface-soft)] animate-pulse" />
          ) : invites.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">暂无邀请码</p>
          ) : (
            <div className="space-y-2.5">
              {invites.map((inv) => (
                <div
                  key={inv.code}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold tracking-wide text-[var(--accent-hover)]">{inv.code}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(inv.code)}
                        className="btn-soft px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedCode === inv.code ? (
                          <Check className="w-3 h-3 text-[#4F8B6D]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedCode === inv.code ? '已复制' : '复制'}
                      </button>
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                      已用 {inv.used_count} / {inv.max_uses}
                      {inv.note ? ` · ${inv.note}` : ''}
                    </div>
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
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}

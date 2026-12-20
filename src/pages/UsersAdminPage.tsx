import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { BowMark } from '../components/BowMark';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { LaceDivider } from '../components/LaceDivider';
import { Layout } from '../components/Layout';
import { MotionSheetModal } from '../components/MotionOverlay';
import { useAuth } from '../context/AuthContext';
import { api, type AdminUserRecord } from '../lib/api';
import { assetUrl, publicPasswordResetLink } from '../lib/config';

function formatDateTime(iso: string | null) {
  if (!iso) return '尚未登录记录';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function UsersAdminPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [summary, setSummary] = useState({ totalUsers: 0, adminCount: 0, disabledCount: 0, totalItems: 0 });
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [detailUser, setDetailUser] = useState<AdminUserRecord | null>(null);
  const [resetLinkModal, setResetLinkModal] = useState<{
    user: AdminUserRecord;
    url: string;
    expiresAt: string;
  } | null>(null);
  const [copiedResetLink, setCopiedResetLink] = useState(false);
  const [bowTarget, setBowTarget] = useState<AdminUserRecord | null>(null);
  const [bowDelta, setBowDelta] = useState('5');
  const [bowNote, setBowNote] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminListUsers(q);
      setUsers(res.users);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载用户列表失败');
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      loadUsers();
    }
  }, [currentUser?.role, loadUsers]);

  if (!currentUser) return null;
  if (currentUser.role !== 'admin') {
    return <Navigate to="/me" replace />;
  }

  const handleToggleRole = async (target: AdminUserRecord) => {
    const nextRole = target.role === 'admin' ? 'user' : 'admin';
    const confirmMsg =
      nextRole === 'admin'
        ? `确定将「${target.nickname}」设为管理员吗？`
        : `确定取消「${target.nickname}」的管理员权限吗？`;
    if (!window.confirm(confirmMsg)) return;
    setBusyId(target.id);
    setError('');
    setNotice('');
    try {
      const res = await api.adminUpdateUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      if (detailUser?.id === target.id) setDetailUser(res.user);
      setNotice(`已更新「${target.nickname}」的权限为${nextRole === 'admin' ? '管理员' : '普通成员'}`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新权限失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleDisabled = async (target: AdminUserRecord) => {
    const nextDisabled = !target.is_disabled;
    const confirmMsg = nextDisabled
      ? `确定停用「${target.nickname}」（@${target.username}）吗？`
      : `确定重新启用「${target.nickname}」（@${target.username}）吗？`;
    if (!window.confirm(confirmMsg)) return;
    setBusyId(target.id);
    setError('');
    setNotice('');
    try {
      const res = await api.adminUpdateUser(target.id, { is_disabled: nextDisabled });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      if (detailUser?.id === target.id) setDetailUser(res.user);
      setNotice(`已${nextDisabled ? '停用' : '恢复启用'}账号「${target.nickname}」`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateResetLink = async (target: AdminUserRecord) => {
    setBusyId(target.id);
    setError('');
    setNotice('');
    try {
      const res = await api.adminCreateResetLink(target.id);
      const url = publicPasswordResetLink(res.token);
      setCopiedResetLink(false);
      setResetLinkModal({ user: target, url, expiresAt: res.expires_at });
      setNotice(`已为「${target.nickname}」生成 30 分钟一次性重置链接`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成重置链接失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyResetLink = async () => {
    if (!resetLinkModal) return;
    try {
      await navigator.clipboard.writeText(resetLinkModal.url);
      setCopiedResetLink(true);
      window.setTimeout(() => setCopiedResetLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAdjustBows = async (e: FormEvent) => {
    e.preventDefault();
    if (!bowTarget) return;
    const deltaNum = Number(bowDelta);
    if (!Number.isInteger(deltaNum) || deltaNum === 0) {
      setError('请输入非零整数（正数发放，负数扣减）');
      return;
    }
    setBusyId(bowTarget.id);
    setError('');
    setNotice('');
    try {
      const res = await api.adminAdjustBows(bowTarget.id, deltaNum, bowNote.trim());
      setUsers((prev) => prev.map((u) => (u.id === bowTarget.id ? res.user : u)));
      if (detailUser?.id === bowTarget.id) setDetailUser(res.user);
      setNotice(
        `已为「${bowTarget.nickname}」${deltaNum > 0 ? '发放' : '扣减'} ${Math.abs(deltaNum)} 个蝴蝶结`,
      );
      setBowTarget(null);
      setBowDelta('5');
      setBowNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '调整蝴蝶结失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (target: AdminUserRecord) => {
    if (
      !window.confirm(
        `⚠️ 确定彻底删除用户「${target.nickname}」（@${target.username}）吗？该账号下的 ${target.item_count} 件衣橱单品和 ${target.coord_count} 条穿搭也将一并删除且无法恢复！`,
      )
    ) {
      return;
    }
    setBusyId(target.id);
    setError('');
    setNotice('');
    try {
      await api.adminDeleteUser(target.id);
      setNotice(`已删除账号「${target.nickname}」`);
      if (detailUser?.id === target.id) setDetailUser(null);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除用户失败');
    } finally {
      setBusyId(null);
    }
  };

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

        <div className="flex items-center gap-2.5">
          <Users className="w-7 h-7 text-[var(--accent)] shrink-0" />
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
            用户管理
          </h1>
        </div>

        {/* Summary Tiles */}
        <div className="grid grid-cols-4 gap-2.5 text-center">
          <div className="lace-card py-3 px-2">
            <div className="font-bold text-lg sm:text-xl text-[var(--accent-hover)] tabular-nums">
              {summary.totalUsers}
            </div>
            <div className="text-xs text-[var(--ink-muted)]">总成员</div>
          </div>
          <div className="lace-card py-3 px-2">
            <div className="font-bold text-lg sm:text-xl text-[var(--ink)] tabular-nums">
              {summary.adminCount}
            </div>
            <div className="text-xs text-[var(--ink-muted)]">管理员</div>
          </div>
          <div className="lace-card py-3 px-2">
            <div className="font-bold text-lg sm:text-xl text-[#B3752E] tabular-nums">
              {summary.disabledCount}
            </div>
            <div className="text-xs text-[var(--ink-muted)]">已停用</div>
          </div>
          <div className="lace-card py-3 px-2">
            <div className="font-bold text-lg sm:text-xl text-[var(--ink)] tabular-nums">
              {summary.totalItems}
            </div>
            <div className="text-xs text-[var(--ink-muted)]">全站裙子</div>
          </div>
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

        {/* Search */}
        <div className="lace-card p-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索昵称、用户名或好友码"
              className="w-full pl-9 pr-3.5 py-2 rounded-full border border-[var(--border-lace)] bg-[var(--surface-soft)] focus:bg-white focus:outline-none focus:border-[var(--accent)] text-sm"
            />
          </div>
        </div>

        {/* Users List */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="lace-card h-28 animate-pulse bg-[var(--surface-soft)]" />
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="lace-card p-8 text-center text-sm text-[var(--ink-muted)]">
            没有匹配的用户记录
          </div>
        ) : (
          <div className="space-y-3">
            {users.map((u) => {
              const isSelf = u.id === currentUser.id;
              return (
                <article key={u.id} className="dollhouse-card p-4 sm:p-5 space-y-3">
                  <CornerFlourishes compact />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {u.avatar_url ? (
                        <img
                          src={assetUrl(u.avatar_url)}
                          alt={u.nickname}
                          className="w-12 h-12 rounded-2xl object-cover border border-[var(--border-lace)] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent-hover)] font-display text-xl font-bold flex items-center justify-center shrink-0">
                          {u.nickname.slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="font-bold text-base truncate">{u.nickname}</h2>
                          <span className="text-xs text-[var(--ink-muted)]">@{u.username}</span>
                          {u.role === 'admin' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-blush)] text-[var(--accent-hover)] border border-[var(--border-lace)]">
                              管理员
                            </span>
                          )}
                          {u.is_disabled && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF0F3] text-[#B83B5E] border border-[#F3B6C6]">
                              已停用
                            </span>
                          )}
                          {isSelf && (
                            <span className="text-xs text-[var(--ink-muted)]">（当前登录）</span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                          {u.friend_code} · 蝴蝶结 {u.bows} · 衣橱 {u.item_count} 件 · 穿搭 {u.coord_count} 套 · 亲友 {u.friend_count} 位
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Row */}
                  <div className="pt-2 border-t border-dotted border-[var(--gold)] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailUser(u)}
                      className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-[var(--accent)]" />
                      详情
                    </button>
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => handleCreateResetLink(u)}
                      className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                      生成重置链接
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBowTarget(u);
                        setBowDelta('5');
                        setBowNote('');
                      }}
                      className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                    >
                      <BowMark className="w-3.5 h-3.5" />
                      调整蝴蝶结
                    </button>
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => handleToggleRole(u)}
                          className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                        >
                          {u.role === 'admin' ? (
                            <Shield className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                          )}
                          {u.role === 'admin' ? '取消管理员' : '设为管理员'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => handleToggleDisabled(u)}
                          className="btn-soft inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                        >
                          {u.is_disabled ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#4F8B6D]" />
                          ) : (
                            <Ban className="w-3.5 h-3.5 text-[#B3752E]" />
                          )}
                          {u.is_disabled ? '恢复启用' : '停用账号'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => handleDeleteUser(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-[#B83B5E] border border-[#F3D0DA] hover:bg-[#FFF0F3] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          删除
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* User Detail Modal */}
      <AnimatePresence>
        {detailUser && (
          <MotionSheetModal
            onClose={() => setDetailUser(null)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/80 shadow-2xl overflow-hidden relative"
            ariaLabel="用户详细信息"
          >
            {(dragControls) => (
              <>
                <CornerFlourishes />
                <div
                  className="bg-[var(--surface-soft)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">用户详细信息</h2>
                <button
                  type="button"
                  onClick={() => setDetailUser(null)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer z-20"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="flex items-center gap-3.5">
                {detailUser.avatar_url ? (
                  <img
                    src={assetUrl(detailUser.avatar_url)}
                    alt={detailUser.nickname}
                    className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-lace)]"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent-hover)] font-display text-2xl font-bold flex items-center justify-center">
                    {detailUser.nickname.slice(0, 1)}
                  </div>
                )}
                <div>
                  <div className="font-bold text-lg">{detailUser.nickname}</div>
                  <div className="text-xs text-[var(--ink-muted)]">
                    @{detailUser.username} · {detailUser.friend_code}
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                    身份：{detailUser.role === 'admin' ? '管理员' : '普通成员'} · 状态：
                    {detailUser.is_disabled ? '已停用' : '正常使用'}
                  </div>
                </div>
              </div>

              {detailUser.bio && (
                <div className="p-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs text-[var(--ink-muted)]">
                  {detailUser.bio}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs">
                <div>
                  <div className="text-[var(--ink-muted)]">衣橱总数 / 公开数</div>
                  <div className="font-semibold tabular-nums mt-0.5">
                    {detailUser.item_count} 件 / {detailUser.public_item_count} 件
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">穿搭日记 / 互关亲友</div>
                  <div className="font-semibold tabular-nums mt-0.5">
                    {detailUser.coord_count} 套 / {detailUser.friend_count} 位
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">价格隐私设置</div>
                  <div className="font-semibold mt-0.5">
                    {detailUser.hide_prices_from_friends ? '对他人隐藏价格' : '向亲友公开价格'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">外部公开分享</div>
                  <div className="font-semibold mt-0.5">
                    {detailUser.public_share_enabled ? (
                      <Link
                        to={`/share/${detailUser.share_slug}`}
                        className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                      >
                        已开启 ({detailUser.share_slug})
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    ) : (
                      '已关闭'
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">当前蝴蝶结</div>
                  <div className="font-semibold tabular-nums mt-0.5">{detailUser.bows} 个</div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">绑定邮箱</div>
                  <div className="font-semibold mt-0.5 break-all">
                    {detailUser.email
                      ? `${detailUser.email}（${detailUser.email_verified ? '已验证' : '未验证'}）`
                      : '未绑定'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">邀请人</div>
                  <div className="font-semibold mt-0.5">{detailUser.inviter_nickname || '自主注册'}</div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">注册时间</div>
                  <div className="font-medium tabular-nums mt-0.5">
                    {formatDateTime(detailUser.created_at)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--ink-muted)]">最近登录活动</div>
                  <div className="font-medium tabular-nums mt-0.5">
                    {formatDateTime(detailUser.last_login_at)}
                  </div>
                </div>
              </div>
            </div>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      {/* Adjust Bows Modal */}
      <AnimatePresence>
        {bowTarget && (
          <MotionSheetModal
            onClose={() => setBowTarget(null)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/80 shadow-2xl overflow-hidden"
            ariaLabel="调整蝴蝶结"
            disableBackdropClose
          >
            {(dragControls) => (
              <>
                <div
                  className="bg-[var(--surface-soft)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">调整蝴蝶结</h2>
                <button
                  type="button"
                  onClick={() => setBowTarget(null)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <form onSubmit={handleAdjustBows} className="p-6 space-y-4">
              <p className="text-xs text-[var(--ink-muted)]">
                成员 <strong>{bowTarget.nickname}</strong> 当前有 <strong>{bowTarget.bows}</strong> 个蝴蝶结。正数发放、负数扣减。
              </p>
              <div>
                <label className="block text-sm font-semibold mb-1">变动数量（整数）</label>
                <input
                  type="number"
                  required
                  step="1"
                  value={bowDelta}
                  onChange={(e) => setBowDelta(e.target.value)}
                  placeholder="例如：5 或 -2"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">备注（选填）</label>
                <input
                  type="text"
                  maxLength={120}
                  value={bowNote}
                  onChange={(e) => setBowNote(e.target.value)}
                  placeholder="例如：活动奖励 / 兑换消耗"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBowTarget(null)}
                  className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={busyId === bowTarget.id}
                  className="btn-primary px-5 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  确认调整
                </button>
              </div>
            </form>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>

      {/* One-time Reset Link Modal */}
      <AnimatePresence>
        {resetLinkModal && (
          <MotionSheetModal
            onClose={() => setResetLinkModal(null)}
            zIndexClass="z-50"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border-2 border-[var(--gold)]/80 shadow-2xl overflow-hidden"
            ariaLabel="一次性重置链接"
          >
            {(dragControls) => (
              <>
                <div
                  className="bg-[var(--surface-soft)] touch-none sm:touch-auto shrink-0"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    dragControls.start(e);
                  }}
                >
                  <div className="sm:hidden pt-2 flex justify-center">
                    <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
                  </div>
                  <div className="px-6 py-3.5 sm:py-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">一次性重置链接</h2>
                <button
                  type="button"
                  onClick={() => setResetLinkModal(null)}
                  className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LaceDivider />
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                请将此链接发给 <strong>{resetLinkModal.user.nickname}</strong>（@{resetLinkModal.user.username}），由本人打开后设置新密码。链接仅限使用 <strong>1 次</strong>，有效期 <strong>30 分钟</strong>（至{' '}
                {formatDateTime(resetLinkModal.expiresAt)}）。
              </p>
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs font-mono text-[var(--ink)] break-all select-all">
                {resetLinkModal.url}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetLinkModal(null)}
                  className="btn-soft px-4 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  关闭
                </button>
                <button
                  type="button"
                  onClick={handleCopyResetLink}
                  className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-sm font-semibold cursor-pointer"
                >
                  {copiedResetLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedResetLink ? '已复制链接' : '复制重置链接'}
                </button>
              </div>
            </div>
              </>
            )}
          </MotionSheetModal>
        )}
      </AnimatePresence>
    </Layout>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { m } from 'motion/react';
import { BowMark } from '../components/BowMark';
import { CameoBrand, CornerFlourishes, PearlDivider } from '../components/DollhouseDecor';
import { LaceDivider } from '../components/LaceDivider';
import { SmoothHeight } from '../components/SmoothHeight';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { PENDING_INVITE_STORAGE_KEY } from '../lib/config';
import { IOS_PANEL_FADE, IOS_SPRING_PILL } from '../lib/motion';

function readStoredInvite(): string {
  try {
    return (sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function AuthPage() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlInvite = (searchParams.get('invite') || '').trim().toUpperCase();
  const initialInvite = urlInvite || readStoredInvite();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(() =>
    initialInvite ? 'register' : 'login',
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [inviteFromLink, setInviteFromLink] = useState(Boolean(initialInvite));
  const [editingInvite, setEditingInvite] = useState(false);
  const [promo, setPromo] = useState<{ active: boolean; bonus_bows: number; ends_at: string } | null>(null);
  const [emailResetEnabled, setEmailResetEnabled] = useState<boolean | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetConfirmPwd, setResetConfirmPwd] = useState('');
  const [resetCooldown, setResetCooldown] = useState(0);
  const [resetSending, setResetSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const t = window.setTimeout(() => setResetCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resetCooldown]);

  useEffect(() => {
    if (mode !== 'forgot' || emailResetEnabled !== null) return;
    api
      .getRecoveryStatus()
      .then((res) => setEmailResetEnabled(res.emailResetEnabled))
      .catch(() => setEmailResetEnabled(false));
  }, [mode, emailResetEnabled]);

  useEffect(() => {
    if (!urlInvite) return;
    try {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, urlInvite);
    } catch {
      // ignore storage errors
    }
    setInviteCode(urlInvite);
    setInviteFromLink(true);
    setEditingInvite(false);
    setMode('register');
  }, [urlInvite]);

  useEffect(() => {
    api
      .getRegisterPromo()
      .then((res) => setPromo(res))
      .catch(() => {});
  }, []);

  const promoDeadlineLabel = (() => {
    if (!promo?.ends_at) return '';
    const d = new Date(promo.ends_at);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}/${d.getDate()}`;
  })();

  const handleSendResetCode = async () => {
    setError('');
    setNotice('');
    if (!resetEmail.trim()) {
      setError('请先输入已验证的邮箱');
      return;
    }
    setResetSending(true);
    try {
      const res = await api.requestPasswordReset(resetEmail.trim());
      setNotice(res.message || '验证码已发送，10 分钟内有效');
      setResetCooldown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送验证码失败');
    } finally {
      setResetSending(false);
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (resetNewPwd.length < 6) {
      setError('新密码至少需要 6 位');
      return;
    }
    if (resetNewPwd !== resetConfirmPwd) {
      setError('两次输入的新密码不一致');
      return;
    }
    setBusy(true);
    try {
      await api.confirmPasswordReset(resetEmail.trim(), resetCode.trim(), resetNewPwd);
      setNotice('密码重置成功，请使用新密码登录');
      setUsername(resetEmail.trim());
      setPassword('');
      setResetCode('');
      setResetNewPwd('');
      setResetConfirmPwd('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : '重置失败，请检查验证码');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await api.login(username.trim(), password);
        setUser(res.user);
      } else if (mode === 'register') {
        const res = await api.register({
          username: username.trim(),
          password,
          nickname: nickname.trim(),
          email: email.trim() || undefined,
          inviteCode: inviteCode.trim(),
        });
        try {
          sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        setUser(res.user);
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请检查输入');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md dollhouse-card">
        <CornerFlourishes />
        <div className="bg-[var(--surface-blush)] px-7 pt-9 pb-6 text-center">
          <CameoBrand size="lg" />
          <p className="text-sm text-[var(--ink-muted)] mt-3">
            记录你的每一条裙子
          </p>
        </div>
        <LaceDivider />

        <div className="p-6 sm:p-7 space-y-5">
          {/* Segmented control */}
          <div className="grid grid-cols-2 p-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border-lace)]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`chip-press relative py-2 rounded-full text-sm font-semibold cursor-pointer ${
                mode === 'login' ? 'text-[var(--accent-hover)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              {mode === 'login' && (
                <m.span
                  layoutId="auth-mode-pill"
                  transition={IOS_SPRING_PILL}
                  className="absolute inset-0 rounded-full bg-white shadow-xs"
                />
              )}
              <span className="relative z-10">登录衣橱</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`chip-press relative py-2 rounded-full text-sm font-semibold cursor-pointer ${
                mode === 'register' ? 'text-[var(--accent-hover)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              {mode === 'register' && (
                <m.span
                  layoutId="auth-mode-pill"
                  transition={IOS_SPRING_PILL}
                  className="absolute inset-0 rounded-full bg-white shadow-xs"
                />
              )}
              <span className="relative z-10">注册账号</span>
            </button>
          </div>

          <SmoothHeight>
            <m.div
              key={mode}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: IOS_PANEL_FADE }}
              className="space-y-4"
            >
          {mode === 'register' && promo?.active && promo.bonus_bows > 0 && (
            <div className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)] text-xs font-semibold text-[var(--accent-hover)]">
              <BowMark className="w-3.5 h-3.5 shrink-0" />
              <span>
                限时注册赠 {promo.bonus_bows} 蝴蝶结{promoDeadlineLabel ? `（截至 ${promoDeadlineLabel}）` : ''}
              </span>
            </div>
          )}

          {notice && (
            <div className="px-4 py-2.5 rounded-xl bg-[#EEF8F2] border border-[#BEE2CD] text-sm text-[#397354]">
              {notice}
            </div>
          )}

          {error && (
            <div className="px-4 py-2.5 rounded-xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
              {error}
            </div>
          )}

          {mode === 'forgot' ? (
            <div className="space-y-3.5">
              {emailResetEnabled === null ? (
                <div className="py-6 text-center text-xs text-[var(--ink-muted)]">正在检查找回方式...</div>
              ) : !emailResetEnabled ? (
                <div className="p-4 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] space-y-2 text-xs text-[var(--ink-muted)] leading-relaxed">
                  <div className="font-semibold text-[var(--ink)]">暂未开启邮箱自助找回</div>
                  <p>请联系管理员，在「用户管理」中为你生成 30 分钟有效的一次性重置密码链接。</p>
                </div>
              ) : (
                <form onSubmit={handleResetSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-sm font-semibold mb-1">已验证邮箱</label>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="输入绑定的邮箱"
                        className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                      />
                      <button
                        type="button"
                        disabled={resetSending || resetCooldown > 0}
                        onClick={handleSendResetCode}
                        className="btn-soft px-3.5 py-2.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {resetCooldown > 0
                          ? `${resetCooldown}s 后重发`
                          : resetSending
                            ? '发送中...'
                            : '发送验证码'}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">6 位验证码</label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={6}
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="输入邮件中的 6 位数字"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm font-mono tracking-widest"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">新密码</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      maxLength={64}
                      value={resetNewPwd}
                      onChange={(e) => setResetNewPwd(e.target.value)}
                      placeholder="至少 6 位"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">确认新密码</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      maxLength={64}
                      value={resetConfirmPwd}
                      onChange={(e) => setResetConfirmPwd(e.target.value)}
                      placeholder="再次输入新密码"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                    />
                  </div>
                  <PearlDivider />
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-primary w-full py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {busy ? '重置中...' : '确认重置密码'}
                  </button>
                </form>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className="w-full text-center text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer pt-1"
              >
                返回登录
              </button>
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-sm font-semibold mb-1">
                {mode === 'login' ? '用户名 / 已验证邮箱' : '用户名'}
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={mode === 'login' ? '输入用户名或已验证邮箱' : '3-24 位字母、数字或下划线'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
              />
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-sm font-semibold mb-1">展示昵称</label>
                  <input
                    type="text"
                    required
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="如：泡芙"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">邮箱（选填）</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="用于找回密码与邮箱登录（注册后可验证）"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-sm font-semibold">密码</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setNotice('');
                      setResetEmail(username.includes('@') ? username.trim() : '');
                    }}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    忘记密码？
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? '输入密码' : '至少 6 位'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
              />
            </div>

            {mode === 'register' && (
              inviteFromLink && inviteCode.trim() && !editingInvite ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--surface-blush)] border border-[var(--border-lace)] text-xs text-[var(--accent-hover)]">
                  <div className="min-w-0 leading-relaxed">
                    已自动绑定好友邀请码{' '}
                    <span className="font-mono font-bold">{inviteCode.trim().toUpperCase()}</span>
                    （注册赠 +2 蝴蝶结并自动互加亲友）
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingInvite(true)}
                    className="shrink-0 px-2 py-0.5 rounded-full bg-white border border-[var(--border-lace)] text-[11px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    修改
                  </button>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-semibold mb-1">邀请码（选填）</label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="填好友邀请码可得 2 个蝴蝶结"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm uppercase"
                  />
                </div>
              )
            )}

            <PearlDivider />
            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {busy ? '请稍候...' : mode === 'login' ? '登录' : '注册'}
            </button>
          </form>
          )}
            </m.div>
          </SmoothHeight>
        </div>
      </div>
    </div>
  );
}

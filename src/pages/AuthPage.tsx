import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BowMark } from '../components/BowMark';
import { CameoBrand, CornerFlourishes, PearlDivider } from '../components/DollhouseDecor';
import { LaceDivider } from '../components/LaceDivider';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { PENDING_INVITE_STORAGE_KEY } from '../lib/config';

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
  const [mode, setMode] = useState<'login' | 'register'>(() => (initialInvite ? 'register' : 'login'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [inviteFromLink, setInviteFromLink] = useState(Boolean(initialInvite));
  const [editingInvite, setEditingInvite] = useState(false);
  const [promo, setPromo] = useState<{ active: boolean; bonus_bows: number; ends_at: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await api.login(username.trim(), password);
        setUser(res.user);
      } else {
        const res = await api.register({
          username: username.trim(),
          password,
          nickname: nickname.trim(),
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
              className={`py-2 rounded-full text-sm font-semibold cursor-pointer transition-colors ${
                mode === 'login' ? 'bg-white text-[var(--accent-hover)] shadow-xs' : 'text-[var(--ink-muted)]'
              }`}
            >
              登录衣橱
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 rounded-full text-sm font-semibold cursor-pointer transition-colors ${
                mode === 'register'
                  ? 'bg-white text-[var(--accent-hover)] shadow-xs'
                  : 'text-[var(--ink-muted)]'
              }`}
            >
              注册账号
            </button>
          </div>

          {mode === 'register' && promo?.active && promo.bonus_bows > 0 && (
            <div className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)] text-xs font-semibold text-[var(--accent-hover)]">
              <BowMark className="w-3.5 h-3.5 shrink-0" />
              <span>
                限时注册赠 {promo.bonus_bows} 蝴蝶结{promoDeadlineLabel ? `（截至 ${promoDeadlineLabel}）` : ''}
              </span>
            </div>
          )}

          {error && (
            <div className="px-4 py-2.5 rounded-xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-sm font-semibold mb-1">用户名</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={mode === 'login' ? '输入用户名' : '3-24 位字母、数字或下划线'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
              />
            </div>

            {mode === 'register' && (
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
            )}

            <div>
              <label className="block text-sm font-semibold mb-1">密码</label>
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
        </div>
      </div>
    </div>
  );
}

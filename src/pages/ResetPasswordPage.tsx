import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, Lock } from 'lucide-react';
import { CameoBrand, CornerFlourishes, PearlDivider } from '../components/DollhouseDecor';
import { IcpFooter } from '../components/IcpFooter';
import { LaceDivider } from '../components/LaceDivider';
import { api } from '../lib/api';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [checking, setChecking] = useState(true);
  const [valid, setValid] = useState(false);
  const [targetNickname, setTargetNickname] = useState('');
  const [usernameMasked, setUsernameMasked] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [invalidMsg, setInvalidMsg] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setChecking(false);
      setValid(false);
      setInvalidMsg('缺少重置令牌，请检查链接是否完整');
      return;
    }
    let cancelled = false;
    setChecking(true);
    api
      .verifyResetToken(token)
      .then((res) => {
        if (cancelled) return;
        setValid(res.valid);
        setTargetNickname(res.nickname);
        setUsernameMasked(res.usernameMasked);
        setExpiresAt(res.expires_at);
      })
      .catch((err) => {
        if (cancelled) return;
        setValid(false);
        setInvalidMsg(err instanceof Error ? err.message : '重置链接无效或已过期');
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('新密码至少需要 6 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }
    setSubmitting(true);
    try {
      await api.confirmResetToken(token, newPassword);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '重置失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const expiresLabel = (() => {
    if (!expiresAt) return '';
    const d = new Date(expiresAt);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  })();

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md dollhouse-card">
        <CornerFlourishes />
        <div className="bg-[var(--surface-blush)] px-7 pt-8 pb-5 text-center">
          <CameoBrand size="md" />
          <p className="text-sm text-[var(--ink-muted)] mt-2.5">设置新的登录密码</p>
        </div>
        <LaceDivider />

        <div className="p-6 sm:p-7 space-y-4">
          {checking ? (
            <div className="py-8 text-center text-sm text-[var(--ink-muted)]">正在校验重置链接...</div>
          ) : done ? (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-[#EEF8F2] text-[#397354] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-[var(--ink)]">密码重置成功</h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  所有旧设备已自动退出，请使用新密码登录。
                </p>
              </div>
              <Link
                to="/auth"
                className="btn-primary inline-flex items-center justify-center w-full py-2.5 rounded-full text-sm font-semibold"
              >
                前往登录
              </Link>
            </div>
          ) : !valid ? (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-[#FFF0F3] text-[#B83B5E] flex items-center justify-center mx-auto">
                <KeyRound className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-[var(--ink)]">链接不可用</h2>
                <p className="text-xs text-[var(--ink-muted)]">{invalidMsg}</p>
              </div>
              <Link
                to="/auth"
                className="btn-soft inline-flex items-center justify-center w-full py-2.5 rounded-full text-sm font-semibold"
              >
                返回登录页
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-lace)] text-xs text-[var(--ink-muted)] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>
                  正在为 <strong className="text-[var(--ink)]">{targetNickname}</strong>（{usernameMasked}）重置密码
                  {expiresLabel ? ` · 有效期至 ${expiresLabel}` : ''}
                </span>
              </div>

              {error && (
                <div className="px-4 py-2.5 rounded-xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold mb-1">新密码</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={64}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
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
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入新密码"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm"
                />
              </div>

              <PearlDivider />
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? '提交中...' : '确认重置密码'}
              </button>
            </form>
          )}
        </div>
      </div>
      <IcpFooter className="mt-6" />
    </div>
  );
}

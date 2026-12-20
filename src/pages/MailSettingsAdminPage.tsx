import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, Send, Trash2 } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api, type MailProvider, type MailSettingsAdmin } from '../lib/api';

export function MailSettingsAdminPage() {
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<MailProvider>('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [hasSmtpPass, setHasSmtpPass] = useState(false);
  const [smtpPassMasked, setSmtpPassMasked] = useState('');

  const [resendKeyInput, setResendKeyInput] = useState('');
  const [hasResendKey, setHasResendKey] = useState(false);
  const [resendKeyMasked, setResendKeyMasked] = useState('');

  const [fromAddr, setFromAddr] = useState('');
  const [testTo, setTestTo] = useState('');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const applySettings = (s: MailSettingsAdmin) => {
    setEnabled(s.enabled);
    setProvider(s.provider || '');
    setSmtpHost(s.smtp_host || '');
    setSmtpPort(String(s.smtp_port || 465));
    setSmtpSecure(Boolean(s.smtp_secure));
    setSmtpUser(s.smtp_user || '');
    setHasSmtpPass(s.has_smtp_pass);
    setSmtpPassMasked(s.smtp_pass_masked || '');
    setHasResendKey(s.has_resend_api_key);
    setResendKeyMasked(s.resend_api_key_masked || '');
    setFromAddr(s.from || '');
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminGetMailSettings();
      applySettings(res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载邮件配置失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadSettings();
    }
  }, [user?.role, loadSettings]);

  if (!user) return null;
  if (user.role !== 'admin') {
    return <Navigate to="/me" replace />;
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const portNum = Number(smtpPort);
      const safePort = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 465;
      const res = await api.adminUpdateMailSettings({
        enabled,
        provider,
        smtp_host: smtpHost.trim(),
        smtp_port: safePort,
        smtp_secure: smtpSecure,
        smtp_user: smtpUser.trim(),
        smtp_pass: smtpPassInput.trim() || undefined,
        resend_api_key: resendKeyInput.trim() || undefined,
        from: fromAddr.trim(),
      });
      applySettings(res.settings);
      setSmtpPassInput('');
      setResendKeyInput('');
      setNotice('邮件服务配置已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleClearSecret = async (which: 'smtp' | 'resend') => {
    const ok = await confirm({
      title: which === 'smtp' ? '清除 SMTP 授权码？' : '清除 Resend API Key？',
      message: '清除后需要重新填写才能发送邮件。',
      confirmText: '确认清除',
      danger: true,
    });
    if (!ok) return;
    setSaving(true);
    setError('');
    try {
      const res = await api.adminUpdateMailSettings(
        which === 'smtp' ? { clear_smtp_pass: true } : { clear_resend_api_key: true },
      );
      applySettings(res.settings);
      if (which === 'smtp') setSmtpPassInput('');
      else setResendKeyInput('');
      toast('已清除密钥');
    } catch (err) {
      setError(err instanceof Error ? err.message : '清除失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!testTo.trim()) {
      setError('请填写测试收件邮箱');
      return;
    }
    setTesting(true);
    setNotice('');
    setError('');
    try {
      const portNum = Number(smtpPort);
      const safePort = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 465;
      await api.adminTestMailSettings({
        to: testTo.trim(),
        provider,
        smtp_host: smtpHost.trim() || undefined,
        smtp_port: safePort,
        smtp_secure: smtpSecure,
        smtp_user: smtpUser.trim() || undefined,
        smtp_pass: smtpPassInput.trim() || undefined,
        resend_api_key: resendKeyInput.trim() || undefined,
        from: fromAddr.trim() || undefined,
      });
      setNotice(`测试邮件已发送至 ${testTo.trim()}，请查收`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '测试发送失败');
    } finally {
      setTesting(false);
    }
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

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight flex items-center gap-2.5">
          <Mail className="w-7 h-7 text-[var(--accent)]" />
          邮件服务设置
        </h1>

        {notice && (
          <div className="px-4 py-3 rounded-2xl bg-[#EEF8F2] border border-[#BEE2CD] text-sm text-[#397354] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="px-4 py-3 rounded-2xl bg-[#FFF0F3] border border-[#F3B6C6] text-sm text-[#B83B5E]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="lace-card h-64 animate-pulse bg-[var(--surface-soft)]" />
        ) : (
          <form onSubmit={handleSave} className="dollhouse-card p-5 sm:p-6 space-y-4">
            <CornerFlourishes />

            <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] cursor-pointer">
              <span className="font-semibold text-sm">启用邮箱验证与找回密码</span>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-5 h-5 accent-[var(--accent)] rounded cursor-pointer"
              />
            </label>

            <div>
              <label className="block text-sm font-semibold mb-1">发信方式</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as MailProvider)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="">暂不启用</option>
                <option value="smtp">SMTP（QQ 邮箱 / 163 邮箱 / 企业邮箱）</option>
                <option value="resend">Resend HTTPS API（免 SMTP 端口）</option>
              </select>
            </div>

            {provider === 'smtp' && (
              <div className="space-y-3.5 pt-2 border-t border-[var(--border-lace)]">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-semibold mb-1">SMTP 服务器</label>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.qq.com / smtp.163.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">端口</label>
                    <input
                      type="number"
                      min="1"
                      max="65535"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      placeholder="465"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm tabular-nums focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                  启用 SSL/TLS（465 端口勾选，587 端口不勾选）
                </label>

                <div>
                  <label className="block text-sm font-semibold mb-1">SMTP 登录邮箱账号</label>
                  <input
                    type="text"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="your@qq.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-sm font-semibold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                      SMTP 授权码 / 密码
                    </label>
                    {hasSmtpPass && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-mono">
                          已配置 {smtpPassMasked}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleClearSecret('smtp')}
                          disabled={saving}
                          className="inline-flex items-center gap-0.5 text-xs text-[#B83B5E] hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          清除
                        </button>
                      </div>
                    )}
                  </div>
                  <input
                    type="password"
                    value={smtpPassInput}
                    onChange={(e) => setSmtpPassInput(e.target.value)}
                    placeholder={hasSmtpPass ? '留空保持当前授权码不变' : '填写邮箱 SMTP 授权码'}
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            )}

            {provider === 'resend' && (
              <div className="space-y-3 pt-2 border-t border-[var(--border-lace)]">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-sm font-semibold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Resend API Key
                    </label>
                    {hasResendKey && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--surface-blush)] text-[var(--accent-hover)] font-mono">
                          已配置 {resendKeyMasked}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleClearSecret('resend')}
                          disabled={saving}
                          className="inline-flex items-center gap-0.5 text-xs text-[#B83B5E] hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          清除
                        </button>
                      </div>
                    )}
                  </div>
                  <input
                    type="password"
                    value={resendKeyInput}
                    onChange={(e) => setResendKeyInput(e.target.value)}
                    placeholder={hasResendKey ? '留空保持当前 Key 不变' : 're_...'}
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold mb-1">发件人地址（From）</label>
              <input
                type="text"
                value={fromAddr}
                onChange={(e) => setFromAddr(e.target.value)}
                placeholder="LOVELO <noreply@yourdomain.com> 或 SMTP 登录邮箱"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="pt-3 border-t border-[var(--border-lace)] space-y-2.5">
              <label className="block text-xs font-semibold text-[var(--ink-muted)]">
                发送测试邮件
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder="输入你的收件邮箱测试"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-[var(--border-lace)] bg-white text-sm focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={handleSendTest}
                  disabled={testing || saving || !provider}
                  className="btn-soft inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send className="w-4 h-4 text-[var(--accent)]" />
                  {testing ? '发送中...' : '发送测试邮件'}
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving || testing}
                className="btn-primary px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? '保存中...' : '保存配置'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Layout>
  );
}

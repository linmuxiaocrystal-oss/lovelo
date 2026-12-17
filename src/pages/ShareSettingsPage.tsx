import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Copy, ExternalLink, Lock } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { publicShareLink } from '../lib/config';

export function ShareSettingsPage() {
  const { user, setUser } = useAuth();
  const [publicShareEnabled, setPublicShareEnabled] = useState(user?.public_share_enabled ?? true);
  const [shareSlug, setShareSlug] = useState(user?.share_slug || '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    setPublicShareEnabled(user.public_share_enabled);
    setShareSlug(user.share_slug);
  }, [user]);

  if (!user) return null;

  const fullShareUrl = publicShareLink(shareSlug.trim() || user.share_slug);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await api.updateProfile({
        public_share_enabled: publicShareEnabled,
        share_slug: shareSlug.trim(),
      });
      setUser(res.user);
      setNotice('公开衣橱分享设置已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(publicShareLink(user.share_slug));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
          公开衣橱分享
        </h1>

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

        <form onSubmit={handleSave} className="dollhouse-card p-5 sm:p-6 space-y-5">
          <CornerFlourishes />

          <label className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] cursor-pointer">
            <div className="text-sm font-semibold">开启公开分享</div>
            <input
              type="checkbox"
              checked={publicShareEnabled}
              onChange={(e) => setPublicShareEnabled(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

          <div>
            <label className="block text-sm font-semibold mb-1.5">自定义分享链接后缀</label>
            <input
              type="text"
              required
              value={shareSlug}
              onChange={(e) => setShareSlug(e.target.value)}
              placeholder="字母、数字或短横线"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
            />
            <p className="text-xs text-[var(--ink-muted)] mt-1.5 break-all">
              保存后访问地址：{fullShareUrl}
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
            >
              {saving ? '保存中...' : '保存分享设置'}
            </button>
          </div>
        </form>

        {user.public_share_enabled && (
          <section className="lace-card p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold">当前生效的分享链接</h2>
              <p className="text-xs text-[var(--ink-muted)] mt-1 break-all">
                {publicShareLink(user.share_slug)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleCopy}
                className="btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? '已复制链接' : '复制分享链接'}
              </button>
              <Link
                to={`/share/${user.share_slug}`}
                className="btn-soft inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-semibold"
              >
                <ExternalLink className="w-4 h-4" />
                访客视角预览
              </Link>
            </div>
          </section>
        )}

        <div className="lace-card p-4 sm:p-5 flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 text-[var(--ink-muted)]">
            <Lock className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <span>
              访客价格显示：
              <strong className="text-[var(--ink)]">
                {user.hide_prices_from_friends ? '已隐藏' : '公开显示'}
              </strong>
            </span>
          </div>
          <Link to="/me/settings" className="text-xs font-semibold text-[var(--accent)] shrink-0">
            去修改
          </Link>
        </div>
      </div>
    </Layout>
  );
}

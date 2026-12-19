import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Sparkles, Trash2 } from 'lucide-react';
import { AvatarCropModal } from '../components/AvatarCropModal';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { ImageLightbox } from '../components/ImageLightbox';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useMotion } from '../context/MotionContext';
import { api } from '../lib/api';
import { assetUrl } from '../lib/config';

export function SettingsPage() {
  const { user, setUser } = useAuth();
  const { toast, confirm } = useFeedback();
  const {
    enabled: effectsEnabled,
    setEnabled: setEffectsEnabled,
    motionOn,
    systemReducedMotion,
    celebrate,
  } = useMotion();

  const [nickname, setNickname] = useState(user?.nickname || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  const [hidePrices, setHidePrices] = useState(user?.hide_prices_from_friends || false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [previewAvatar, setPreviewAvatar] = useState(false);

  useEffect(() => {
    if (!user) return;
    setNickname(user.nickname);
    setBio(user.bio);
    setAvatarUrl(user.avatar_url);
    setHidePrices(user.hide_prices_from_friends);
  }, [user]);

  const handleAvatarSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    if (!picked.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    setError('');
    setCropFile(picked);
  };

  const handleAvatarCropConfirm = async (croppedFile: File) => {
    setUploadingAvatar(true);
    setError('');
    try {
      const urls = await api.uploadFiles([croppedFile]);
      if (urls[0]) {
        setAvatarUrl(urls[0]);
        setCropFile(null);
        setNotice('头像已裁剪，点击「保存设置」后生效');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '头像上传失败');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        nickname: nickname.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl,
        hide_prices_from_friends: hidePrices,
      };
      if (newPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const res = await api.updateProfile(payload);
      setUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setNotice('个人资料与隐私设置已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleClearDemo = async () => {
    const ok = await confirm({
      title: '清空示例数据？',
      message: '你的真实记录不受影响。',
      confirmText: '确认清空',
      danger: true,
    });
    if (!ok) return;
    const res = await api.clearDemo();
    const me = await api.me();
    setUser(me.user);
    toast(`已清理 ${res.removedItems} 件示例单品与 ${res.removedCoords} 条穿搭`);
  };

  const handleEffectsToggle = (next: boolean) => {
    setEffectsEnabled(next);
    if (!next) {
      toast('已关闭浪漫动效', 'default');
    } else if (systemReducedMotion) {
      toast('已开启，但系统「减少动态效果」仍会暂停特效', 'default');
    } else {
      toast('已开启浪漫动效');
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

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
          设置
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

        <form onSubmit={handleSaveProfile} className="dollhouse-card p-5 sm:p-6 space-y-5">
          <CornerFlourishes />

          <div className="flex items-center gap-4">
            {avatarUrl ? (
              <button
                type="button"
                onClick={() => setPreviewAvatar(true)}
                title="点击放大查看"
                className="rounded-2xl overflow-hidden cursor-zoom-in shrink-0"
              >
                <img
                  src={assetUrl(avatarUrl)}
                  alt={nickname}
                  className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-lace)]"
                />
              </button>
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent-hover)] font-display text-3xl font-bold flex items-center justify-center">
                {nickname.slice(0, 1) || 'L'}
              </div>
            )}
            <label className="btn-soft inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer">
              <ImagePlus className="w-4 h-4 text-[var(--accent)]" />
              更换头像
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarSelect}
                className="hidden"
              />
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">展示昵称</label>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">衣橱签名简介</label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] text-sm resize-none"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] cursor-pointer">
            <div>
              <div className="text-sm font-semibold">隐藏所有价格</div>
              <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                亲友与公开链接不可见
              </div>
            </div>
            <input
              type="checkbox"
              checked={hidePrices}
              onChange={(e) => setHidePrices(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-lace)]">
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">
                当前密码
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="留空则不改密码"
                className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-lace)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-muted)] mb-1">新密码</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="至少 6 位"
                className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-lace)] text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary px-6 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
            >
              {saving ? '保存中...' : '保存设置'}
            </button>
          </div>
        </form>

        <section className="lace-card p-5 sm:p-6 space-y-4 border-[#F2C7D4]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-[var(--surface-blush)] border border-[var(--gold)]/70 text-[var(--accent)] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[var(--ink)]">浪漫动效</h2>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5 leading-relaxed">
                  飘落花瓣、卡片错落入场、点赞爱心迸发、补尾款庆祝彩带与 AI 魔法棒加载
                </p>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
              <input
                type="checkbox"
                role="switch"
                aria-label="浪漫动效"
                checked={effectsEnabled}
                onChange={(e) => handleEffectsToggle(e.target.checked)}
                className="peer sr-only"
              />
              <span className="w-11 h-6 rounded-full bg-[#ead7dd] transition-colors peer-checked:bg-[var(--accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)]/40 peer-focus-visible:ring-offset-2" />
              <span
                aria-hidden="true"
                className={`absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
                  effectsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </label>
          </div>

          {systemReducedMotion && (
            <p className="text-xs text-[var(--ink-muted)] bg-[var(--surface-soft)] border border-[var(--border-lace)] rounded-xl px-3 py-2 leading-relaxed">
              检测到系统开启了「减少动态效果」，浪漫特效将自动暂停；这是无障碍设置，关闭系统选项后即可生效。
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
              开关立即生效，仅保存在当前设备。关闭后不影响正常的按压与弹窗反馈。
            </p>
            {motionOn && (
              <button
                type="button"
                onClick={() => celebrate()}
                className="btn-soft inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                预览庆祝彩带
              </button>
            )}
          </div>
        </section>

        {user?.is_demo && (
          <section className="lace-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#F2C7D4]">
            <h2 className="font-display text-lg font-bold">清空示例数据</h2>
            <button
              type="button"
              onClick={handleClearDemo}
              className="btn-soft inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold text-[#B83B5E] shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              清空示例
            </button>
          </section>
        )}
        <AvatarCropModal
          file={cropFile}
          uploading={uploadingAvatar}
          onCancel={() => {
            if (!uploadingAvatar) setCropFile(null);
          }}
          onConfirm={handleAvatarCropConfirm}
        />
        {previewAvatar && avatarUrl && (
          <ImageLightbox
            images={[avatarUrl]}
            initialIndex={0}
            onClose={() => setPreviewAvatar(false)}
          />
        )}
      </div>
    </Layout>
  );
}

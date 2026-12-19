import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Trash2 } from 'lucide-react';
import { AvatarCropModal } from '../components/AvatarCropModal';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { ImageLightbox } from '../components/ImageLightbox';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { assetUrl } from '../lib/config';

export function SettingsPage() {
  const { user, setUser } = useAuth();
  const { toast, confirm } = useFeedback();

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

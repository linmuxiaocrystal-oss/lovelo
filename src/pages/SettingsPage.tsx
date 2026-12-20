import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BellRing, CheckCircle2, ImagePlus, Mail, Trash2 } from 'lucide-react';
import { AvatarCropModal } from '../components/AvatarCropModal';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { useFeedback } from '../components/FeedbackProvider';
import { ImageLightbox } from '../components/ImageLightbox';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { assetUrl } from '../lib/config';
import { isNativeApp } from '../lib/native';
import {
  getBalanceNotifyStatus,
  requestBalanceNotifyPermission,
  sendTestBalanceNotification,
  setBalanceNotifyEnabled,
  syncBalanceDueNotifications,
  type BalanceNotifyStatus,
} from '../lib/nativeNotifications';

export function SettingsPage() {
  const { user, setUser } = useAuth();
  const { toast, confirm } = useFeedback();

  const [nickname, setNickname] = useState(user?.nickname || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  const [hidePrices, setHidePrices] = useState(user?.hide_prices_from_friends || false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [bindEmail, setBindEmail] = useState(user?.email || '');
  const [emailCode, setEmailCode] = useState('');
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [notifyStatus, setNotifyStatus] = useState<BalanceNotifyStatus | null>(null);
  const [notifyBusy, setNotifyBusy] = useState(false);

  useEffect(() => {
    if (!isNativeApp()) return;
    getBalanceNotifyStatus()
      .then(setNotifyStatus)
      .catch(() => {});
  }, []);

  const refreshNotifyStatus = async () => {
    const next = await getBalanceNotifyStatus();
    setNotifyStatus(next);
  };

  const handleToggleBalanceNotify = async () => {
    if (!notifyStatus || notifyBusy) return;
    setNotifyBusy(true);
    try {
      const nextEnabled = !notifyStatus.enabled;
      setBalanceNotifyEnabled(nextEnabled);
      if (nextEnabled) {
        const granted = await requestBalanceNotifyPermission();
        if (!granted) {
          setBalanceNotifyEnabled(false);
          toast('请在系统设置中允许 LOVELO 发送通知', 'error');
          await refreshNotifyStatus();
          return;
        }
      }
      const res = await api.listItems();
      const scheduled = await syncBalanceDueNotifications(res.items);
      await refreshNotifyStatus();
      toast(nextEnabled ? `已开启尾款提醒（已排程 ${scheduled} 条）` : '已关闭尾款到期提醒');
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setNotifyBusy(false);
    }
  };

  const handleTestBalanceNotify = async () => {
    if (notifyBusy) return;
    setNotifyBusy(true);
    try {
      const ok = await sendTestBalanceNotification();
      await refreshNotifyStatus();
      if (ok) {
        toast('已安排测试通知，3 秒后弹出');
      } else {
        toast('无法发送通知，请在系统设置开启权限', 'error');
      }
    } finally {
      setNotifyBusy(false);
    }
  };
  const [previewAvatar, setPreviewAvatar] = useState(false);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = window.setTimeout(() => setEmailCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [emailCooldown]);

  useEffect(() => {
    if (!user) return;
    setNickname(user.nickname);
    setBio(user.bio);
    setAvatarUrl(user.avatar_url);
    setHidePrices(user.hide_prices_from_friends);
    setBindEmail((prev) => prev || user.email || '');
  }, [user]);

  const handleSendEmailCode = async () => {
    setError('');
    setNotice('');
    if (!bindEmail.trim()) {
      setError('请先填写邮箱地址');
      return;
    }
    setSendingEmailCode(true);
    try {
      const res = await api.sendEmailBindCode(bindEmail.trim());
      setNotice(res.message || '验证码已发送至邮箱');
      setEmailCooldown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送验证码失败');
    } finally {
      setSendingEmailCode(false);
    }
  };

  const handleVerifyEmail = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setVerifyingEmail(true);
    try {
      const res = await api.verifyEmailBind(bindEmail.trim(), emailCode.trim());
      setUser(res.user);
      setEmailCode('');
      setNotice('邮箱验证并绑定成功，可用于邮箱登录与找回密码');
    } catch (err) {
      setError(err instanceof Error ? err.message : '邮箱验证失败');
    } finally {
      setVerifyingEmail(false);
    }
  };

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

        <form onSubmit={handleVerifyEmail} className="dollhouse-card p-5 sm:p-6 space-y-3.5">
          <CornerFlourishes />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Mail className="w-4 h-4 text-[var(--accent)]" />
              邮箱与找回密码
            </h2>
            {user?.email_verified ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EEF8F2] text-[#397354] text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                已验证
              </span>
            ) : user?.email ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFF5EC] text-[#A85F24] text-xs font-semibold">
                待验证
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-soft)] text-[var(--ink-muted)] text-xs font-semibold">
                未绑定
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            验证绑定后，可用邮箱登录，忘记密码时也可通过邮件验证码自助找回。
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              required
              value={bindEmail}
              onChange={(e) => setBindEmail(e.target.value)}
              placeholder="输入你的常用邮箱"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm"
            />
            <button
              type="button"
              disabled={sendingEmailCode || emailCooldown > 0}
              onClick={handleSendEmailCode}
              className="btn-soft px-4 py-2.5 rounded-full text-xs sm:text-sm font-semibold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {emailCooldown > 0
                ? `${emailCooldown}s 后重发`
                : sendingEmailCode
                  ? '发送中...'
                  : '发送验证码'}
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              inputMode="numeric"
              maxLength={6}
              value={emailCode}
              onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="输入 6 位数字验证码"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[var(--border-lace)] bg-white text-sm font-mono tracking-widest"
            />
            <button
              type="submit"
              disabled={verifyingEmail || emailCode.length !== 6}
              className="btn-primary px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {verifyingEmail ? '验证中...' : '验证并绑定'}
            </button>
          </div>
        </form>

        {isNativeApp() && notifyStatus && (
          <section className="lace-card p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BellRing className="w-5 h-5 text-[var(--accent)] shrink-0" />
                <h2 className="font-display text-lg font-bold">尾款到期系统通知</h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  notifyStatus.enabled && notifyStatus.permission === 'granted'
                    ? 'bg-[#EEF8F2] text-[#2F7D57]'
                    : 'bg-[var(--surface-blush)] text-[var(--ink-muted)]'
                }`}
              >
                {notifyStatus.permission === 'denied'
                  ? '权限已关闭'
                  : notifyStatus.enabled && notifyStatus.permission === 'granted'
                    ? `已排程 ${notifyStatus.scheduledCount} 条`
                    : notifyStatus.enabled
                      ? '待授权'
                      : '已停用'}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              预约裙子将在截止前 3 天、前 1 天及当天早上 09:30 通过安卓系统本地通知提醒你，点击直达账本。
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={notifyBusy}
                onClick={handleToggleBalanceNotify}
                className={`${notifyStatus.enabled ? 'btn-soft' : 'btn-primary'} px-4 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50`}
              >
                {notifyStatus.enabled ? '关闭提醒' : '开启尾款提醒'}
              </button>
              <button
                type="button"
                disabled={notifyBusy}
                onClick={handleTestBalanceNotify}
                className="btn-soft px-4 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                发送测试通知
              </button>
            </div>
          </section>
        )}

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

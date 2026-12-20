import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Check, Copy, Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import QRCode from 'qrcode';
import { LaceDivider } from './LaceDivider';
import { MotionDialogModal } from './MotionOverlay';
import { assetUrl, BASE_PATH } from '../lib/config';
import {
  APP_APK_FILENAME,
  GITHUB_APK_URL,
  type ClientEnv,
} from '../lib/native';

export function AppDownloadPanel({ env }: { env: ClientEnv }) {
  const apkUrl = assetUrl(`/downloads/${APP_APK_FILENAME}`);
  const downloadPageUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${BASE_PATH}/download` : '';
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (env !== 'desktop' || !downloadPageUrl) return;
    let active = true;
    QRCode.toDataURL(downloadPageUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#3D242C', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [env, downloadPageUrl]);

  const handleCopyLink = async () => {
    if (!downloadPageUrl) return;
    try {
      await navigator.clipboard.writeText(downloadPageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (env === 'wechat') {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-[#FFF6F8] border border-[#F2CAD7] px-4 py-3 text-xs sm:text-sm text-[#A93F60] leading-relaxed">
          微信 / QQ 内置浏览器会拦截安装包下载，请点击右上角 <strong>···</strong> 选择「
          <strong>在浏览器打开</strong>」后即可下载。
        </div>

        <button
          type="button"
          onClick={handleCopyLink}
          className="btn-primary w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? '已复制下载链接' : '复制下载页链接'}
        </button>

        <a
          href={GITHUB_APK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] underline pt-1"
        >
          <span>备用下载（GitHub）</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    );
  }

  if (env === 'ios') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
          <Share className="w-4 h-4 text-[var(--accent)]" />
          <span>iPhone 添加到桌面</span>
        </div>
        <ol className="space-y-2 text-sm text-[var(--ink)] pl-5 list-decimal">
          <li>确认使用 Safari 浏览器打开本页</li>
          <li>点击底部工具栏「分享」图标</li>
          <li>选择「添加到主屏幕」</li>
        </ol>
      </div>
    );
  }

  if (env === 'desktop') {
    return (
      <div className="space-y-3 text-center">
        <div className="inline-flex flex-col items-center gap-2 p-3.5 rounded-2xl bg-white border border-[var(--border-lace)]">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="手机扫码下载 LOVELO" className="w-40 h-40 block rounded-lg" />
          ) : (
            <div className="w-40 h-40 rounded-lg bg-[var(--surface-soft)] animate-pulse" />
          )}
          <span className="text-xs text-[var(--ink-muted)]">手机扫码下载安装</span>
        </div>

        <a
          href={apkUrl}
          download={APP_APK_FILENAME}
          className="btn-primary w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold"
        >
          <Download className="w-4 h-4" />
          直接下载安卓 APK
        </a>

        <a
          href={GITHUB_APK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] underline"
        >
          <span>备用下载（GitHub）</span>
          <ExternalLink className="w-3 h-3" />
        </a>

        <div className="rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-lace)] px-3.5 py-2.5 text-xs text-[var(--ink-muted)] text-left leading-relaxed">
          <span className="font-semibold text-[var(--ink)]">iPhone 用户：</span>
          用手机扫码并在 Safari 打开，点击底部「分享」→「添加到主屏幕」即可像 App 一样使用。
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <a
        href={apkUrl}
        download={APP_APK_FILENAME}
        className="btn-primary w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold"
      >
        <Download className="w-4 h-4" />
        下载安卓安装包 (APK · 2.8 MB)
      </a>

      <p className="text-xs text-center text-[var(--ink-muted)]">
        下载后点击安装，若提示未知来源请允许
      </p>

      <a
        href={GITHUB_APK_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] underline"
      >
        <span>备用下载（GitHub）</span>
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
}

export function AppDownloadModal({
  open,
  env,
  onClose,
}: {
  open: boolean;
  env: ClientEnv;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <MotionDialogModal
          onClose={onClose}
          zIndexClass="z-50"
          backdropClassName="bg-[#3D242C]/40 md:backdrop-blur-[2px]"
          panelClassName="bg-white w-full max-w-sm rounded-3xl border-2 border-[var(--gold)]/85 shadow-2xl overflow-hidden"
          ariaLabel="获取 LOVELO App"
        >
          <div className="bg-[var(--surface-soft)]">
            <div className="px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="font-display text-lg font-bold text-[var(--ink)]">获取 LOVELO App</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center text-[var(--ink-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <LaceDivider />
          </div>

          <div className="p-5">
            <AppDownloadPanel env={env} />
          </div>
        </MotionDialogModal>
      )}
    </AnimatePresence>
  );
}

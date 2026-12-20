import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export type ClientEnv = 'android' | 'ios' | 'wechat' | 'desktop';

export const APP_VERSION = 'v1.1.0';
export const APP_APK_FILENAME = 'LOVELO-v1.1.0.apk';
export const GITHUB_APK_URL =
  'https://github.com/linmuxiaocrystal-oss/lovelo/releases/download/v1.1.0/LOVELO-v1.1.0.apk';
export const GITHUB_RELEASE_URL =
  'https://github.com/linmuxiaocrystal-oss/lovelo/releases/latest';

const BANNER_DISMISSED_KEY = 'lovelo_app_banner_dismissed_until';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

export function shouldShowAppPromo(): boolean {
  return !isNativeApp() && !isStandalonePwa();
}

export function detectClientEnv(): ClientEnv {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/MicroMessenger|\bQQ\//i.test(ua)) {
    return 'wechat';
  }
  const isTouchMac = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isTouchMac) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function isAppBannerDismissed(): boolean {
  try {
    const raw = window.localStorage.getItem(BANNER_DISMISSED_KEY);
    if (!raw) return false;
    return Number(raw) > Date.now();
  } catch {
    return false;
  }
}

export function dismissAppBanner(days = 7): void {
  try {
    const until = Date.now() + days * 24 * 60 * 60 * 1000;
    window.localStorage.setItem(BANNER_DISMISSED_KEY, String(until));
  } catch {
    // ignore storage errors in private mode
  }
}

export function initNativeShell(onBack: () => void): () => void {
  if (!isNativeApp()) {
    return () => {};
  }

  StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  StatusBar.setBackgroundColor({ color: '#FFFFFF' }).catch(() => {});

  const listenerPromise = CapApp.addListener('backButton', () => {
    onBack();
  });

  return () => {
    listenerPromise.then((handle) => handle.remove()).catch(() => {});
  };
}

export function minimizeNativeApp(): void {
  if (!isNativeApp()) return;
  CapApp.minimizeApp().catch(() => {});
}

export async function saveDataUrlImage(dataUrl: string, filename: string): Promise<void> {
  if (!isNativeApp()) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }

  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const safeName = filename.replace(/[\\/:*?"<>|]/g, '_');

  const writeRes = await Filesystem.writeFile({
    path: safeName,
    data: base64,
    directory: Directory.Cache,
  });

  await Share.share({
    title: safeName,
    files: [writeRes.uri],
  });
}

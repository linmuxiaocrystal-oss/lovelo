import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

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

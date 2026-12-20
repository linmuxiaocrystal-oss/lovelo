import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNativeApp } from './native';

function fallbackVibrate(durationMs: number): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(durationMs);
  } catch {
    // ignore unsupported vibration errors
  }
}

/** 轻柔触感：点赞种草 */
export function hapticLight(): void {
  if (!isNativeApp()) return;
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

/** 中等触感：长按弹出快捷菜单 */
export function hapticMedium(): void {
  if (!isNativeApp()) {
    fallbackVibrate(14);
    return;
  }
  Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {
    fallbackVibrate(14);
  });
}

/** 成功双振触感：补尾款转已拥有 */
export function hapticSuccess(): void {
  if (!isNativeApp()) {
    fallbackVibrate(18);
    return;
  }
  Haptics.notification({ type: NotificationType.Success }).catch(() => {
    fallbackVibrate(18);
  });
}

import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { isNativeApp } from './native';

const CHANNEL_ID = 'balance_due';
const ENABLED_KEY = 'lovelo_balance_notify_enabled';
const PROMPTED_KEY = 'lovelo_balance_notify_prompted';
const ID_MIN = 100000;
const ID_MAX = 999999;
const TEST_NOTIFICATION_ID = 990001;

const OFFSET_DAYS: Array<{ offset: number; label: (price: string) => string }> = [
  { offset: -3, label: (price) => `还有 3 天截止${price}，记得提前准备好预算哦` },
  { offset: -1, label: (price) => `明天就是尾款截止日啦${price}` },
  { offset: 0, label: (price) => `今天是尾款截止日${price}，付完记得在 LOVELO 点「已补尾款」` },
];

export interface BalanceReminderItem {
  id: number;
  name: string;
  status?: string;
  balance_price: number | null;
  balance_due_date: string;
}

export interface BalanceNotifyStatus {
  supported: boolean;
  permission: string;
  enabled: boolean;
  scheduledCount: number;
}

export function isBalanceNotifyEnabled(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setBalanceNotifyEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function hasPromptedOnce(): boolean {
  try {
    return window.localStorage.getItem(PROMPTED_KEY) === '1';
  } catch {
    return false;
  }
}

function markPromptedOnce(): void {
  try {
    window.localStorage.setItem(PROMPTED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function makeNotificationId(itemId: number, offsetIdx: number): number {
  return ID_MIN + (Math.abs(itemId) % 80000) * 10 + offsetIdx;
}

function parseDueDateAt930(dateStr: string, offsetDays: number): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return new Date(year, month - 1, day + offsetDays, 9, 30, 0, 0);
}

async function ensureChannel(): Promise<void> {
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: '尾款到期提醒',
      description: '预约裙子尾款到期前本地系统提醒',
      importance: 4,
      vibration: true,
      lights: true,
      lightColor: '#D96B8A',
    });
  } catch {
    // ignore on platforms without channels
  }
}

async function cancelExistingBalanceNotifications(): Promise<void> {
  try {
    const pending = await LocalNotifications.getPending();
    const toCancel = (pending.notifications || []).filter(
      (n) => n.id >= ID_MIN && n.id <= ID_MAX,
    );
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({
        notifications: toCancel.map((n) => ({ id: n.id })),
      });
    }
  } catch {
    // ignore
  }
}

export async function requestBalanceNotifyPermission(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    await ensureChannel();
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const next = await LocalNotifications.requestPermissions();
    return next.display === 'granted';
  } catch {
    return false;
  }
}

export async function getBalanceNotifyStatus(): Promise<BalanceNotifyStatus> {
  if (!isNativeApp()) {
    return {
      supported: false,
      permission: 'unsupported',
      enabled: false,
      scheduledCount: 0,
    };
  }
  try {
    const perm = await LocalNotifications.checkPermissions();
    const pending = await LocalNotifications.getPending();
    const scheduledCount = (pending.notifications || []).filter(
      (n) => n.id >= ID_MIN && n.id <= ID_MAX,
    ).length;
    return {
      supported: true,
      permission: perm.display,
      enabled: isBalanceNotifyEnabled(),
      scheduledCount,
    };
  } catch {
    return {
      supported: true,
      permission: 'prompt',
      enabled: isBalanceNotifyEnabled(),
      scheduledCount: 0,
    };
  }
}

/**
 * 同步预约款尾款到期本地系统通知（提前 3 天 / 提前 1 天 / 当天 09:30）。
 * 每次调用会先清理旧的尾款通知并重建排程，确保补尾款或改日期后不误报。
 */
export async function syncBalanceDueNotifications(
  items: BalanceReminderItem[],
  options: { requestPermission?: boolean } = {},
): Promise<number> {
  if (!isNativeApp()) return 0;

  try {
    await ensureChannel();
    await cancelExistingBalanceNotifications();

    if (!isBalanceNotifyEnabled()) {
      return 0;
    }

    const preorders = items.filter(
      (item) =>
        (item.status === undefined || item.status === 'preorder') &&
        /^\d{4}-\d{2}-\d{2}$/.test((item.balance_due_date || '').trim()),
    );

    const nowMs = Date.now() + 60_000;
    const notifications: LocalNotificationSchema[] = [];

    for (const item of preorders) {
      const priceText =
        item.balance_price !== null && Number.isFinite(item.balance_price)
          ? `（待补 ¥${item.balance_price}）`
          : '';
      OFFSET_DAYS.forEach((rule, offsetIdx) => {
        const at = parseDueDateAt930(item.balance_due_date, rule.offset);
        if (!at || at.getTime() <= nowMs) return;
        notifications.push({
          id: makeNotificationId(item.id, offsetIdx),
          title: `尾款提醒 · ${item.name}`,
          body: rule.label(priceText),
          channelId: CHANNEL_ID,
          schedule: { at, allowWhileIdle: true },
          extra: { route: '/ledger', itemId: item.id },
        });
      });
    }

    if (notifications.length === 0) {
      return 0;
    }

    const perm = await LocalNotifications.checkPermissions();
    let granted = perm.display === 'granted';
    if (!granted && (options.requestPermission || !hasPromptedOnce())) {
      markPromptedOnce();
      const asked = await LocalNotifications.requestPermissions();
      granted = asked.display === 'granted';
    }
    if (!granted) {
      return 0;
    }

    await LocalNotifications.schedule({ notifications });
    return notifications.length;
  } catch {
    return 0;
  }
}

export async function sendTestBalanceNotification(): Promise<boolean> {
  if (!isNativeApp()) return false;
  const granted = await requestBalanceNotifyPermission();
  if (!granted) return false;
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: 'LOVELO 尾款提醒测试',
          body: '系统本地通知已就绪！点击可直接打开账本查看近期尾款',
          channelId: CHANNEL_ID,
          schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true },
          extra: { route: '/ledger' },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export function registerNotificationTapHandler(onNavigate: (route: string) => void): () => void {
  if (!isNativeApp()) return () => {};
  const handlePromise = LocalNotifications.addListener(
    'localNotificationActionPerformed',
    (action) => {
      const route = action.notification?.extra?.route;
      if (typeof route === 'string' && route.startsWith('/')) {
        onNavigate(route);
      } else {
        onNavigate('/ledger');
      }
    },
  );
  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type SocialUnreadSummary } from '../lib/api';
import { useAuth } from './AuthContext';

interface SocialContextValue extends SocialUnreadSummary {
  refreshUnread: () => Promise<void>;
}

const EMPTY_SUMMARY: SocialUnreadSummary = {
  unreadMessages: 0,
  pendingRequests: 0,
  totalBadge: 0,
};

const SocialContext = createContext<SocialContextValue>({
  ...EMPTY_SUMMARY,
  refreshUnread: async () => {},
});

export function SocialProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<SocialUnreadSummary>(EMPTY_SUMMARY);

  const refreshUnread = useCallback(async () => {
    if (!user) {
      setSummary(EMPTY_SUMMARY);
      return;
    }
    try {
      const res = await api.getSocialUnreadCount();
      setSummary({
        unreadMessages: Number(res.unreadMessages) || 0,
        pendingRequests: Number(res.pendingRequests) || 0,
        totalBadge: Number(res.totalBadge) || 0,
      });
    } catch {
      // Keep last known badge silently
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setSummary(EMPTY_SUMMARY);
      return;
    }

    refreshUnread();

    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshUnread();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshUnread();
      }
    }, 45_000);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.clearInterval(timer);
    };
  }, [user, refreshUnread]);

  return (
    <SocialContext.Provider value={{ ...summary, refreshUnread }}>
      {children}
    </SocialContext.Provider>
  );
}

export function useSocial(): SocialContextValue {
  return useContext(SocialContext);
}

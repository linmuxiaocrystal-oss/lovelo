import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, type AnnouncementRecord } from '../lib/api';
import { BowMark } from './BowMark';
import { CornerFlourishes } from './DollhouseDecor';
import { LaceDivider } from './LaceDivider';

export function AnnouncementModal() {
  const { user } = useAuth();
  const [queue, setQueue] = useState<AnnouncementRecord[]>([]);
  const [acknowledging, setAcknowledging] = useState(false);

  const fetchUnread = useCallback(async () => {
    if (!user) {
      setQueue([]);
      return;
    }
    try {
      const res = await api.getUnreadAnnouncements();
      setQueue(res.announcements);
    } catch {
      // ignore transient network errors
    }
  }, [user]);

  useEffect(() => {
    fetchUnread();
  }, [fetchUnread]);

  useEffect(() => {
    if (!user) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchUnread();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [user, fetchUnread]);

  if (!user || queue.length === 0) return null;

  const current = queue[0];

  const handleAcknowledge = async () => {
    if (acknowledging) return;
    setAcknowledging(true);
    try {
      await api.markAnnouncementRead(current.id);
      setQueue((prev) => prev.filter((item) => item.id !== current.id));
    } catch {
      // fallback remove locally to avoid blocking user if offline
      setQueue((prev) => prev.filter((item) => item.id !== current.id));
    } finally {
      setAcknowledging(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#3D242C]/45 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={current.title}
    >
      <div className="bg-white w-full max-w-sm rounded-3xl border-2 border-[var(--gold)]/90 shadow-2xl overflow-hidden relative">
        <CornerFlourishes />

        <div className="bg-[var(--surface-blush)] px-6 pt-6 pb-4 text-center">
          <div className="w-11 h-11 rounded-2xl bg-white border border-[var(--gold)] mx-auto mb-2.5 flex items-center justify-center shadow-xs">
            <BowMark className="w-6 h-6" />
          </div>
          <span className="inline-block px-3 py-0.5 rounded-full bg-white border border-[var(--border-lace)] text-[11px] font-bold text-[var(--accent-hover)]">
            {current.tag || '公告通知'}
          </span>
          <h2 className="font-display text-xl font-bold text-[var(--ink)] mt-2.5 leading-snug">
            {current.title}
          </h2>
          <div className="text-[11px] text-[var(--ink-muted)] mt-1 tabular-nums">
            {current.updated_at.slice(0, 10)}
          </div>
        </div>

        <LaceDivider />

        <div className="p-6 space-y-5">
          <p className="text-sm leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
            {current.content}
          </p>

          <button
            type="button"
            disabled={acknowledging}
            onClick={handleAcknowledge}
            className="btn-primary w-full py-2.5 rounded-full text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {queue.length > 1 ? `我知道了（还有 ${queue.length - 1} 条）` : '我知道了'}
          </button>
        </div>
      </div>
    </div>
  );
}

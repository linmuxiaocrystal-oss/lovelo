import { useState } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { AppDownloadPanel } from '../components/AppDownloadPanel';
import { CameoBrand, CornerFlourishes } from '../components/DollhouseDecor';
import { LaceDivider } from '../components/LaceDivider';
import { SmoothHeight } from '../components/SmoothHeight';
import { useAuth } from '../context/AuthContext';
import { assetUrl } from '../lib/config';
import { APP_VERSION, detectClientEnv, type ClientEnv } from '../lib/native';
import { IOS_PANEL_FADE, IOS_SPRING_PILL } from '../lib/motion';

const ENV_SWITCHER: Array<{ key: ClientEnv; label: string }> = [
  { key: 'android', label: '安卓' },
  { key: 'ios', label: 'iPhone' },
  { key: 'desktop', label: '电脑' },
];

export function AppDownloadPage() {
  const { user } = useAuth();
  const [activeEnv, setActiveEnv] = useState<ClientEnv>(() => detectClientEnv());

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-cream)] text-[var(--ink)]">
      <header className="sticky top-0 z-20">
        <div className="glass-header pt-[env(safe-area-inset-top)]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-4">
            <Link to="/" className="shrink-0">
              <CameoBrand />
            </Link>
            <Link
              to={user ? '/' : '/auth'}
              className="text-xs sm:text-sm font-semibold text-[var(--accent-hover)] hover:underline"
            >
              {user ? '返回衣橱' : '打开网页版'}
            </Link>
          </div>
        </div>
        <LaceDivider />
      </header>

      <main className="flex-1 max-w-md w-full mx-auto px-4 py-8 space-y-5">
        <section className="dollhouse-card p-6 text-center space-y-3">
          <CornerFlourishes />
          <img
            src={assetUrl('/icons/icon-192.png')}
            alt="LOVELO"
            className="w-16 h-16 rounded-2xl mx-auto border-2 border-[var(--gold)] bg-[var(--surface-blush)] object-cover"
          />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
              LOVELO 手机端
            </h1>
            <span className="inline-block mt-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-[var(--surface-soft)] border border-[var(--border-lace)] text-[var(--ink-muted)]">
              {APP_VERSION} · 数据与网页实时互通
            </span>
          </div>
        </section>

        <section className="lace-card p-5 sm:p-6">
          <SmoothHeight>
            <m.div
              key={activeEnv}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: IOS_PANEL_FADE }}
            >
              <AppDownloadPanel env={activeEnv} />
            </m.div>
          </SmoothHeight>
        </section>

        <div className="flex items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
          <span>其他设备：</span>
          {ENV_SWITCHER.map((item) => {
            const active = activeEnv === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveEnv(item.key)}
                className={`chip-press relative px-2.5 py-1 rounded-full cursor-pointer ${
                  active ? 'text-[var(--accent-hover)] font-semibold' : 'hover:text-[var(--ink)]'
                }`}
              >
                {active && (
                  <m.span
                    layoutId="download-env-pill"
                    transition={IOS_SPRING_PILL}
                    className="absolute inset-0 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BookHeart, Download, HeartHandshake, Plus, Shirt, UserRound, WalletCards } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { assetUrl } from '../lib/config';
import { CameoBrand } from './DollhouseDecor';
import { LaceDivider } from './LaceDivider';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS = [
  { to: '/', label: '衣橱', icon: Shirt },
  { to: '/coords', label: '穿搭', icon: BookHeart },
  { to: '/ledger', label: '账本', icon: WalletCards },
  { to: '/friends', label: '亲友', icon: HeartHandshake },
  { to: '/me', label: '我的', icon: UserRound },
];

export function Layout({
  children,
  onQuickAdd,
}: {
  children: ReactNode;
  onQuickAdd?: () => void;
}) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  const handleAddClick = () => {
    if (onQuickAdd) {
      onQuickAdd();
    } else {
      navigate('/?add=1');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-cream)] text-[var(--ink)]">
      {/* Desktop & Mobile Top Header */}
      <header className="sticky top-0 z-30">
        <div className="bg-white/95 backdrop-blur-md pt-[env(safe-area-inset-top)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <NavLink to="/" className="shrink-0 group transition-transform duration-200 hover:scale-[1.03]">
              <CameoBrand />
            </NavLink>

            {/* Desktop Single-line Nav */}
            <nav className="hidden md:flex items-center gap-1" aria-label="主导航">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => {
                    const active = isActive || (item.to === '/me' && (location.pathname.startsWith('/me') || location.pathname.startsWith('/settings')));
                    return `px-3.5 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--surface-blush)] text-[var(--accent-hover)] font-bold border border-[var(--border-lace)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[#FFF5F7]'
                    }`;
                  }}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              {installEvent && (
                <button
                  type="button"
                  onClick={handleInstall}
                  className="btn-soft hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                  title="安装 LOVELO 到桌面"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                  安装应用
                </button>
              )}

              <button
                type="button"
                onClick={handleAddClick}
                className="btn-primary hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold cursor-pointer ring-2 ring-[#FCE0E8] ring-offset-1"
              >
                <Plus className="w-4 h-4" />
                记新裙子
              </button>

              {user && (
                <NavLink
                  to="/me"
                  className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border border-[var(--gold)] bg-[var(--surface-soft)] hover:bg-[var(--surface-blush)] transition-colors duration-150"
                >
                  {user.avatar_url ? (
                    <img
                      src={assetUrl(user.avatar_url)}
                      alt={user.nickname}
                      className="w-7 h-7 rounded-full object-cover bg-white border border-[var(--border-lace)]"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--accent-hover)] text-xs font-bold flex items-center justify-center">
                      {user.nickname.slice(0, 1)}
                    </span>
                  )}
                  <span className="text-sm font-medium max-w-[84px] truncate">{user.nickname}</span>
                </NavLink>
              )}
            </div>
          </div>
        </div>
        <LaceDivider />
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {children}
      </main>

      {/* Mobile Floating Add Button */}
      {location.pathname === '/' && (
        <button
          type="button"
          onClick={handleAddClick}
          className="md:hidden fixed right-4 bottom-20 z-30 btn-primary w-13 h-13 rounded-full shadow-lg ring-2 ring-[#FCE0E8] ring-offset-2 flex items-center justify-center cursor-pointer"
          aria-label="记新裙子"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Bottom 5-Tab Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/96 backdrop-blur-md border-t-2 border-[var(--gold)]/70 pb-[env(safe-area-inset-bottom)]"
        aria-label="移动端导航"
      >
        <div className="grid grid-cols-5 h-15">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => {
                  const active = isActive || (item.to === '/me' && (location.pathname.startsWith('/me') || location.pathname.startsWith('/settings')));
                  return `flex flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                    active ? 'text-[var(--accent-hover)] font-semibold' : 'text-[var(--ink-muted)]'
                  }`;
                }}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

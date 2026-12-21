import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { m } from 'motion/react';
import {
  ArrowUp,
  BookHeart,
  Download,
  HeartHandshake,
  Plus,
  Shirt,
  Smartphone,
  UserRound,
  WalletCards,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { assetUrl } from '../lib/config';
import {
  IOS_PAGE_POP,
  IOS_PAGE_PUSH,
  IOS_PAGE_TAB,
  IOS_SPRING_PILL,
  resolveRouteTransition,
} from '../lib/motion';
import {
  APP_VERSION,
  detectClientEnv,
  dismissAppBanner,
  isAppBannerDismissed,
  shouldShowAppPromo,
} from '../lib/native';
import { AppDownloadModal } from './AppDownloadPanel';
import { CameoBrand } from './DollhouseDecor';
import { LaceDivider } from './LaceDivider';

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
  const { totalBadge } = useSocial();
  const location = useLocation();
  const badgeText = totalBadge > 99 ? '99+' : String(totalBadge);
  const navigate = useNavigate();

  const [env] = useState(() => detectClientEnv());
  const showPromo = shouldShowAppPromo();
  const [bannerDismissed, setBannerDismissed] = useState(() => isAppBannerDismissed());
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackTop(window.scrollY > 360);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const showAndroidHeaderBtn = showPromo && env === 'android';
  const showTopBanner = showPromo && env !== 'android' && !bannerDismissed;
  const routeKind = resolveRouteTransition(location.pathname);
  const pageInitial =
    routeKind === 'push'
      ? { opacity: 0, x: 18 }
      : routeKind === 'pop'
        ? { opacity: 0, x: -14 }
        : { opacity: 0, y: 6 };
  const pageTransition =
    routeKind === 'push'
      ? IOS_PAGE_PUSH
      : routeKind === 'pop'
        ? IOS_PAGE_POP
        : IOS_PAGE_TAB;

  const bannerCopy =
    env === 'ios'
      ? { text: '添加 LOVELO 到主屏幕', btn: '查看步骤' }
      : env === 'wechat'
        ? { text: '点右上角 ··· 在浏览器打开下载 App', btn: '查看指引' }
        : { text: `LOVELO 手机 App (${APP_VERSION})`, btn: '扫码 / 下载' };

  const handleDismissBanner = () => {
    dismissAppBanner(7);
    setBannerDismissed(true);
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
        <div className="glass-header pt-[env(safe-area-inset-top)]">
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
                    const active =
                      isActive ||
                      (item.to === '/me' &&
                        (location.pathname.startsWith('/me') || location.pathname.startsWith('/settings')));
                    return `relative px-3.5 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors duration-[260ms] ease-[var(--ease-ios)] ${
                      active
                        ? 'text-[var(--accent-hover)] font-bold'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[#FFF5F7]'
                    }`;
                  }}
                >
                  {({ isActive }) => {
                    const active =
                      isActive ||
                      (item.to === '/me' &&
                        (location.pathname.startsWith('/me') || location.pathname.startsWith('/settings')));
                    return (
                      <>
                        {active && (
                          <m.span
                            layoutId="desktop-nav-pill"
                            transition={IOS_SPRING_PILL}
                            className="absolute inset-0 rounded-full glass-dock-thumb"
                          />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-1">
                          <span>{item.label}</span>
                          {item.to === '/friends' && totalBadge > 0 && (
                            <span
                              aria-label={`${totalBadge} 条未读提醒`}
                              className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold leading-none flex items-center justify-center shadow-xs tabular-nums"
                            >
                              {badgeText}
                            </span>
                          )}
                        </span>
                      </>
                    );
                  }}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {showAndroidHeaderBtn && (
                <button
                  type="button"
                  onClick={() => setShowDownloadModal(true)}
                  className="btn-soft inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                  下载 App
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
                  className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border border-transparent bg-[var(--surface-blush)]/78 hover:bg-[var(--surface-blush)] transition-colors duration-[260ms] ease-[var(--ease-ios)]"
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

        {/* Plan 2 Banner for iOS / WeChat & QQ / Desktop */}
        {showTopBanner && (
          <div className="bg-[rgba(255,242,245,0.78)] backdrop-blur-md border-y border-[var(--border-lace)]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-white border border-[var(--gold)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Smartphone className="w-3.5 h-3.5" />
                </span>
                <span className="font-semibold text-[var(--ink)] truncate">{bannerCopy.text}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDownloadModal(true)}
                  className="px-3 py-1 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold cursor-pointer transition-colors"
                >
                  {bannerCopy.btn}
                </button>
                <button
                  type="button"
                  onClick={handleDismissBanner}
                  aria-label="关闭提示"
                  className="p-1 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        <LaceDivider />
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-28 md:pb-12 overflow-x-clip">
        <m.div
          key={location.pathname}
          initial={pageInitial}
          animate={{ opacity: 1, x: 0, y: 0, transition: pageTransition }}
        >
          {children}
        </m.div>
      </main>

      {/* Back To Top Floating Button */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="回到顶部"
        title="回到顶部"
        className={`glass-orb !fixed left-4 md:left-auto md:right-6 bottom-[5.75rem] md:bottom-8 z-30 w-10 h-10 rounded-full text-[var(--accent-hover)] flex items-center justify-center cursor-pointer transition-all duration-300 ease-[var(--ease-ios)] active:scale-92 ${
          showBackTop
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 translate-y-3 scale-90 pointer-events-none'
        }`}
      >
        <ArrowUp className="relative z-10 w-4 h-4" />
      </button>

      {/* Mobile Floating Add Button */}
      {location.pathname === '/' && (
        <button
          type="button"
          onClick={handleAddClick}
          className="md:hidden fixed right-4 bottom-[5.75rem] z-30 btn-primary w-13 h-13 rounded-full shadow-lg ring-2 ring-[#FCE0E8] ring-offset-2 flex items-center justify-center cursor-pointer"
          aria-label="记新裙子"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Floating Liquid Glass 5-Tab Dock */}
      <nav
        className="md:hidden fixed left-3 right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 rounded-[32px] glass-dock overflow-hidden"
        aria-label="移动端导航"
      >
        <div className="grid grid-cols-5 h-16 p-1.5 items-center relative">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => {
                  const active =
                    isActive ||
                    (item.to === '/me' &&
                      (location.pathname.startsWith('/me') || location.pathname.startsWith('/settings')));
                  return `nav-item-press relative flex flex-col items-center justify-center gap-0.5 h-full rounded-[26px] text-[11px] font-medium ${
                    active ? 'text-[var(--accent-hover)] font-bold' : 'text-[var(--ink-muted)]'
                  }`;
                }}
              >
                {({ isActive }) => {
                  const active =
                    isActive ||
                    (item.to === '/me' &&
                      (location.pathname.startsWith('/me') || location.pathname.startsWith('/settings')));
                  return (
                    <>
                      {active && (
                        <m.span
                          layoutId="mobile-nav-pill"
                          transition={IOS_SPRING_PILL}
                          className="absolute inset-0 rounded-[26px] glass-dock-thumb"
                        />
                      )}
                      <span className="relative z-10">
                        <Icon
                          className={`w-5 h-5 transition-transform duration-300 ease-[var(--ease-ios)] ${
                            active ? '-translate-y-0.5 scale-105' : ''
                          }`}
                        />
                        {item.to === '/friends' && totalBadge > 0 && (
                          <span
                            aria-label={`${totalBadge} 条未读提醒`}
                            className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--accent)] text-white text-[9px] font-bold leading-none flex items-center justify-center shadow-xs tabular-nums"
                          >
                            {badgeText}
                          </span>
                        )}
                      </span>
                      <span className="relative z-10">{item.label}</span>
                    </>
                  );
                }}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <AppDownloadModal
        open={showDownloadModal}
        env={env}
        onClose={() => setShowDownloadModal(false)}
      />
    </div>
  );
}

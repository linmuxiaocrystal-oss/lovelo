import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnnouncementModal } from './components/AnnouncementModal';
import { FeedbackProvider } from './components/FeedbackProvider';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MotionProvider } from './context/MotionContext';
import { BASE_PATH, PENDING_INVITE_STORAGE_KEY } from './lib/config';
import { initNativeShell, minimizeNativeApp } from './lib/native';
import { registerNotificationTapHandler } from './lib/nativeNotifications';
import { AuthPage } from './pages/AuthPage';
import { WardrobePage } from './pages/WardrobePage';

const AiSettingsAdminPage = lazy(() =>
  import('./pages/AiSettingsAdminPage').then((m) => ({ default: m.AiSettingsAdminPage })),
);
const MailSettingsAdminPage = lazy(() =>
  import('./pages/MailSettingsAdminPage').then((m) => ({ default: m.MailSettingsAdminPage })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const AnnouncementsAdminPage = lazy(() =>
  import('./pages/AnnouncementsAdminPage').then((m) => ({ default: m.AnnouncementsAdminPage })),
);
const AppDownloadPage = lazy(() =>
  import('./pages/AppDownloadPage').then((m) => ({ default: m.AppDownloadPage })),
);
const CatalogPage = lazy(() =>
  import('./pages/CatalogPage').then((m) => ({ default: m.CatalogPage })),
);
const CoordsPage = lazy(() =>
  import('./pages/CoordsPage').then((m) => ({ default: m.CoordsPage })),
);
const FeedbackPage = lazy(() =>
  import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
);
const FriendWardrobePage = lazy(() =>
  import('./pages/FriendWardrobePage').then((m) => ({ default: m.FriendWardrobePage })),
);
const FriendsPage = lazy(() =>
  import('./pages/FriendsPage').then((m) => ({ default: m.FriendsPage })),
);
const InvitesPage = lazy(() =>
  import('./pages/InvitesPage').then((m) => ({ default: m.InvitesPage })),
);
const LedgerPage = lazy(() =>
  import('./pages/LedgerPage').then((m) => ({ default: m.LedgerPage })),
);
const PosterPage = lazy(() =>
  import('./pages/PosterPage').then((m) => ({ default: m.PosterPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const PublicSharePage = lazy(() =>
  import('./pages/PublicSharePage').then((m) => ({ default: m.PublicSharePage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ShareSettingsPage = lazy(() =>
  import('./pages/ShareSettingsPage').then((m) => ({ default: m.ShareSettingsPage })),
);
const UsersAdminPage = lazy(() =>
  import('./pages/UsersAdminPage').then((m) => ({ default: m.UsersAdminPage })),
);

function PageFallback() {
  return (
    <div className="min-h-dvh bg-[var(--bg-cream)] flex items-center justify-center text-sm text-[var(--ink-muted)]">
      加载中...
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return <PageFallback />;
  }
  if (!user) {
    const params = new URLSearchParams(location.search);
    const inv = (params.get('invite') || '').trim().toUpperCase();
    if (inv) {
      try {
        sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, inv);
      } catch {
        // ignore storage errors
      }
      return <Navigate to={`/auth?invite=${encodeURIComponent(inv)}`} replace />;
    }
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

function InviteRedirect() {
  const { code = '' } = useParams();
  const { user, loading } = useAuth();
  const clean = code.trim().toUpperCase();
  useEffect(() => {
    if (!clean) return;
    try {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
    } catch {
      // ignore storage errors
    }
  }, [clean]);
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return (
    <Navigate
      to={clean ? `/auth?invite=${encodeURIComponent(clean)}` : '/auth'}
      replace
    />
  );
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function NativeBridge() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const cleanupShell = initNativeShell(() => {
      if (location.pathname !== '/' && location.pathname !== '/auth') {
        navigate(-1);
      } else {
        minimizeNativeApp();
      }
    });
    const cleanupNotify = registerNotificationTapHandler((route) => {
      navigate(route);
    });
    return () => {
      cleanupShell();
      cleanupNotify();
    };
  }, [location.pathname, navigate]);

  return null;
}

export function App() {
  return (
    <AuthProvider>
      <MotionProvider>
        <FeedbackProvider>
        <BrowserRouter basename={BASE_PATH || '/'}>
        <NativeBridge />
        <AnnouncementModal />
        <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route
            path="/auth"
            element={
              <GuestOnly>
                <AuthPage />
              </GuestOnly>
            }
          />
          <Route path="/invite/:code" element={<InviteRedirect />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/share/:slug" element={<PublicSharePage />} />
          <Route path="/download" element={<AppDownloadPage />} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <WardrobePage />
              </RequireAuth>
            }
          />
          <Route
            path="/coords"
            element={
              <RequireAuth>
                <CoordsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/ledger"
            element={
              <RequireAuth>
                <LedgerPage />
              </RequireAuth>
            }
          />
          <Route
            path="/friends"
            element={
              <RequireAuth>
                <FriendsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/friends/:userId"
            element={
              <RequireAuth>
                <FriendWardrobePage />
              </RequireAuth>
            }
          />
          <Route
            path="/me"
            element={
              <RequireAuth>
                <ProfilePage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/catalog"
            element={
              <RequireAuth>
                <CatalogPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/settings"
            element={
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/share"
            element={
              <RequireAuth>
                <ShareSettingsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/poster"
            element={
              <RequireAuth>
                <PosterPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/invites"
            element={
              <RequireAuth>
                <InvitesPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/users"
            element={
              <RequireAuth>
                <UsersAdminPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/announcements"
            element={
              <RequireAuth>
                <AnnouncementsAdminPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/ai-settings"
            element={
              <RequireAuth>
                <AiSettingsAdminPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/mail-settings"
            element={
              <RequireAuth>
                <MailSettingsAdminPage />
              </RequireAuth>
            }
          />
          <Route
            path="/me/feedback"
            element={
              <RequireAuth>
                <FeedbackPage />
              </RequireAuth>
            }
          />
          <Route path="/me/app" element={<Navigate to="/download" replace />} />
          <Route path="/settings" element={<Navigate to="/me/settings" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
        </FeedbackProvider>
      </MotionProvider>
    </AuthProvider>
  );
}

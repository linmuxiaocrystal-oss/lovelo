import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnnouncementModal } from './components/AnnouncementModal';
import { FeedbackProvider } from './components/FeedbackProvider';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MotionProvider } from './context/MotionContext';
import { BASE_PATH, PENDING_INVITE_STORAGE_KEY } from './lib/config';
import { initNativeShell, minimizeNativeApp } from './lib/native';
import { AiSettingsAdminPage } from './pages/AiSettingsAdminPage';
import { AnnouncementsAdminPage } from './pages/AnnouncementsAdminPage';
import { AppDownloadPage } from './pages/AppDownloadPage';
import { AuthPage } from './pages/AuthPage';
import { CatalogPage } from './pages/CatalogPage';
import { CoordsPage } from './pages/CoordsPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { FriendWardrobePage } from './pages/FriendWardrobePage';
import { FriendsPage } from './pages/FriendsPage';
import { InvitesPage } from './pages/InvitesPage';
import { LedgerPage } from './pages/LedgerPage';
import { PosterPage } from './pages/PosterPage';
import { ProfilePage } from './pages/ProfilePage';
import { PublicSharePage } from './pages/PublicSharePage';
import { SettingsPage } from './pages/SettingsPage';
import { ShareSettingsPage } from './pages/ShareSettingsPage';
import { UsersAdminPage } from './pages/UsersAdminPage';
import { WardrobePage } from './pages/WardrobePage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-dvh bg-[var(--bg-cream)] flex items-center justify-center text-sm text-[var(--ink-muted)]">
        加载中...
      </div>
    );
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
    return initNativeShell(() => {
      if (location.pathname !== '/' && location.pathname !== '/auth') {
        navigate(-1);
      } else {
        minimizeNativeApp();
      }
    });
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
      </BrowserRouter>
        </FeedbackProvider>
      </MotionProvider>
    </AuthProvider>
  );
}

import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { LogoMark } from './components/Logo';
import { ToastProvider } from './components/ui';
import { AuthProvider, useAuth } from './context';
import { AppLayout } from './pages/AppLayout';
import { DashboardPage } from './pages/Dashboard';
import { InboxPage } from './pages/Inbox';
import { KnowledgePage } from './pages/Knowledge';
import { LandingPage } from './pages/Landing';
import { LeadsPage } from './pages/Leads';
import { LoginPage } from './pages/Login';
import { MediaPage } from './pages/Media';
import { OnboardingPage } from './pages/Onboarding';
import { RegisterPage } from './pages/Register';
import { SettingsPage } from './pages/Settings';

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas">
      <div className="animate-pulse-ring rounded-2xl">
        <LogoMark size={46} />
      </div>
      <div className="text-sm text-muted">Loading your workspace…</div>
    </div>
  );
}

function RequireAuth() {
  const { tenant, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!tenant) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

function PublicOnly() {
  const { tenant, loading } = useAuth();
  if (loading) return <Splash />;
  if (tenant) return <Navigate to={tenant.onboardingComplete ? '/app' : '/onboarding'} replace />;
  return <Outlet />;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route element={<PublicOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
            <Route element={<RequireAuth />}>
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/app" element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="inbox" element={<InboxPage />} />
                <Route path="knowledge" element={<KnowledgePage />} />
                <Route path="media" element={<MediaPage />} />
                <Route path="leads" element={<LeadsPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

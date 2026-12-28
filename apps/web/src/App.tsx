import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Layout } from './components/Layout';
import { Empty, ErrorState, LinkButton, Loading } from './components/ui';
import { onUnauthorized } from './lib/api';
import { keys, useAuthStatus } from './lib/queries';
import { useTheme } from './lib/theme';
import { ActivityPage } from './pages/Activity';
import { CredentialsPage } from './pages/Credentials';
import { DashboardPage } from './pages/Dashboard';
import { JobDetailPage } from './pages/JobDetail';
import { JobsPage } from './pages/Jobs';
import { JobWizardPage } from './pages/JobWizard';
import { LoginPage, SetupPage } from './pages/Auth';
import { PoliciesPage } from './pages/Policies';
import { PreferencesPage } from './pages/Preferences';
import { RunDetailPage } from './pages/RunDetail';
import { RunsPage } from './pages/Runs';
import { SecurityPage } from './pages/Security';

export function App() {
  const status = useAuthStatus();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  useTheme(); // keeps the theme in sync with the saved preference and the OS setting

  // A 401 anywhere means the session expired: drop cached data and go to login.
  useEffect(() => onUnauthorized(() => {
    qc.clear();
    void qc.invalidateQueries({ queryKey: keys.auth });
    navigate('/login', { replace: true, state: { from: location.pathname, expired: true } });
  }), [qc, navigate, location.pathname]);

  // Move focus to the page on navigation so screen readers and keyboard users start at the content.
  // (The scroll reset happens in Layout once the leaving page has animated out.)
  useEffect(() => { document.getElementById('main')?.focus({ preventScroll: true }); }, [location.pathname]);

  if (status.isPending) return <div className="flex min-h-dvh items-center justify-center"><Loading label="Starting GitVault…" /></div>;
  if (status.isError) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="glass w-full max-w-md rounded-card">
          <ErrorState title="GitVault is not reachable" error={status.error} onRetry={() => void status.refetch()} retrying={status.isFetching} />
        </div>
      </div>
    );
  }

  const { setupComplete, authenticated } = status.data;
  if (!setupComplete) {
    return <Routes><Route path="/setup" element={<SetupPage />} /><Route path="*" element={<Navigate to="/setup" replace />} /></Routes>;
  }
  if (!authenticated) {
    return <Routes><Route path="/login" element={<LoginPage />} /><Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} /></Routes>;
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="jobs/new" element={<JobWizardPage />} />
        <Route path="jobs/:id" element={<JobDetailPage />} />
        <Route path="runs" element={<RunsPage />} />
        <Route path="runs/:id" element={<RunDetailPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="credentials" element={<CredentialsPage />} />
        <Route path="policies" element={<PoliciesPage />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="preferences" element={<PreferencesPage />} />
        {/* Older links */}
        <Route path="settings" element={<Navigate to="/security" replace />} />
        <Route path="repositories" element={<Navigate to="/jobs" replace />} />
        <Route path="history" element={<Navigate to="/runs" replace />} />
        <Route path="setup" element={<Navigate to="/" replace />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function NotFound() {
  return (
    <div className="glass rounded-card">
      <Empty title="Page not found" icon="info" action={<LinkButton to="/" variant="secondary">Go to overview</LinkButton>}>
        The address may be mistyped, or the item was deleted.
      </Empty>
    </div>
  );
}

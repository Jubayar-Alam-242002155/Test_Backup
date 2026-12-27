import { useMutation, useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router';
import { api } from '../lib/api';
import { relativeTime } from '../lib/format';
import { keys, useAuthStatus, useDashboard } from '../lib/queries';
import { Icon, type IconName } from './icons';
import { cn } from './ui';

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/jobs', label: 'Jobs', icon: 'jobs' },
  { to: '/runs', label: 'Run history', icon: 'history' },
  { to: '/credentials', label: 'Credentials', icon: 'key' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export function Layout() {
  const auth = useAuthStatus();
  const dash = useDashboard();
  const qc = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api.post('/auth/logout'),
    // Stop polling first and switch to the login screen, then drop cached data:
    // otherwise an in-flight poll gets a 401 and shows "session expired".
    onSettled: async () => {
      await qc.cancelQueries();
      qc.setQueryData(keys.auth, { setupComplete: true, authenticated: false, username: null });
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== keys.auth[0] });
    },
  });
  const worker = dash.data?.worker;

  return (
    <div className="min-h-screen">
      <a href="#main" className="glass-strong sr-only z-50 rounded-lg px-3 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="sticky top-0 z-20 px-3 pt-3 sm:px-4">
        <div className="glass mx-auto flex h-16 max-w-6xl items-center gap-4 rounded-2xl px-3 sm:px-4">
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-violet-500 shadow-lg shadow-brand-600/30 ring-1 ring-white/40">
              <Icon name="vault" className="h-5 w-5 text-white" />
            </span>
            <span className="hidden sm:inline">GitVault</span>
          </NavLink>
          <nav aria-label="Main" className="flex flex-1 gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end ?? false}
                title={n.label}
                className={({ isActive }) => cn(
                  'flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm transition duration-200',
                  isActive
                    ? 'bg-white/80 font-medium text-slate-900 shadow-sm ring-1 ring-white/80 dark:bg-white/15 dark:text-white dark:ring-white/10'
                    : 'text-slate-600 hover:bg-white/50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white',
                )}
              >
                <Icon name={n.icon} />
                <span className="hidden md:inline">{n.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-2 text-sm">
            {worker && (
              <span className="glass-subtle hidden items-center gap-2 rounded-full px-3 py-1.5 text-xs text-slate-700 lg:flex dark:text-slate-300" title={worker.lastBeatAt ? `Last heartbeat ${relativeTime(worker.lastBeatAt)}` : 'No heartbeat yet'}>
                <span className="relative flex h-2 w-2">
                  {worker.healthy && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" />}
                  <span className={cn('relative inline-flex h-2 w-2 rounded-full', worker.healthy ? 'bg-emerald-500' : 'bg-red-500')} />
                </span>
                Worker {worker.healthy ? 'online' : 'offline'}
              </span>
            )}
            <span className="hidden text-slate-600 xl:inline dark:text-slate-400">{auth.data?.username}</span>
            <button type="button" onClick={() => logout.mutate()} className="flex h-10 cursor-pointer items-center gap-2 rounded-xl px-3 text-slate-700 transition hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10">
              <Icon name="logout" /><span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

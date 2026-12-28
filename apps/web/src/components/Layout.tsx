import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { Link, NavLink, useLocation, useNavigate, useOutlet } from 'react-router';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { relativeTime } from '../lib/format';
import { keys, useAuthStatus, useDashboard } from '../lib/queries';
import { useSidebarCollapsed, useTheme, type ThemePref } from '../lib/theme';
import { Icon, type IconName } from './icons';
import { ErrorBoundary } from './ErrorBoundary';
import { Menu } from './menu';
import { Button, IconButton, SlidingIndicator, useSlidingIndicator } from './ui';

interface NavItem { to: string; label: string; icon: IconName; end?: boolean }
const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: 'overview', end: true },
      { to: '/jobs', label: 'Repositories', icon: 'repo' },
      { to: '/runs', label: 'Backup history', icon: 'history' },
      { to: '/activity', label: 'Activity monitor', icon: 'activity' },
    ],
  },
  {
    section: 'Configuration',
    items: [
      { to: '/credentials', label: 'GitHub accounts', icon: 'github' },
      { to: '/policies', label: 'Backup policies', icon: 'policy' },
      { to: '/security', label: 'Security', icon: 'shield' },
      { to: '/preferences', label: 'Preferences', icon: 'preferences' },
    ],
  },
];

/** Phone tab bar: the pages people open every day. Everything else is under More (the drawer). */
const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Overview', icon: 'overview', end: true },
  { to: '/jobs', label: 'Repos', icon: 'repo' },
  { to: '/jobs/new', label: 'New', icon: 'plus' },
  { to: '/runs', label: 'History', icon: 'history' },
];

/** Section and page name for the top bar breadcrumb and the document title. */
function routeMeta(path: string): { section: string; page: string } {
  if (path === '/jobs/new') return { section: 'Repositories', page: 'New backup' };
  if (/^\/jobs\/\d+/.test(path)) return { section: 'Repositories', page: 'Repository' };
  if (/^\/runs\/\d+/.test(path)) return { section: 'Backup history', page: 'Run' };
  for (const g of NAV) for (const i of g.items) {
    if (i.end ? path === i.to : path.startsWith(i.to)) return { section: g.section, page: i.label };
  }
  return { section: 'Workspace', page: 'Not found' };
}

const THEME_ICON: Record<ThemePref, IconName> = { system: 'monitor', light: 'sun', dark: 'moon' };

export function Layout() {
  const auth = useAuthStatus();
  const dash = useDashboard();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { collapsed, setCollapsed } = useSidebarCollapsed();
  const { pref, setPref } = useTheme();
  const [drawer, setDrawer] = useState(false);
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

  const meta = routeMeta(location.pathname);
  useEffect(() => { document.title = `${meta.page} · GitVault`; }, [meta.page]);
  useEffect(() => { setDrawer(false); }, [location.pathname]);

  const worker = dash.data?.worker;
  const problems = (dash.data?.counts.needsAttention ?? 0) + (dash.data?.counts.failing ?? 0);
  const username = auth.data?.username ?? '';

  return (
    <div className="relative min-h-dvh">
      {/* Full-height strip behind the fixed sidebar (long pages, overscroll, full-page screenshots). */}
      <div aria-hidden className={cn('glass-side pointer-events-none absolute inset-y-0 left-0 hidden border-r border-[var(--glass-border)] transition-[width] duration-200 lg:block', collapsed ? 'w-16' : 'w-[232px]')} />
      <a href="#main" className="sr-only z-toast rounded-lg bg-[var(--glass-strong)] px-3 py-2 text-sm font-medium shadow-lg focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>

      {/* Desktop sidebar */}
      <aside
        className={cn('glass-side z-sidebar fixed inset-y-0 left-0 hidden flex-col border-r border-[var(--glass-border)] shadow-[1px_0_0_var(--line)] transition-[width] duration-200 lg:flex', collapsed ? 'w-16' : 'w-[232px]')}
        aria-label="Sidebar"
      >
        <div className={cn('flex h-15 shrink-0 items-center border-b border-line', collapsed ? 'justify-center px-2' : 'px-4')}>
          <Brand compact={collapsed} />
        </div>
        <SidebarNav collapsed={collapsed} problems={problems} />
        <div className={cn('shrink-0 border-t border-line p-2', collapsed ? 'space-y-1' : 'space-y-1.5')}>
          {worker && <WorkerStatus healthy={worker.healthy} lastBeatAt={worker.lastBeatAt} compact={collapsed} />}
          <button type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn('flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-[10px] text-[13px] font-medium text-muted transition-colors hover:bg-hover-strong hover:text-fg', collapsed ? 'justify-center' : 'px-2.5')}>
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} className="h-4 w-4" />{!collapsed && 'Collapse'}
          </button>
        </div>
      </aside>

      <MobileDrawer open={drawer} onClose={() => setDrawer(false)} problems={problems} worker={worker} />

      <div className={cn('flex min-h-dvh flex-col transition-[padding] duration-200', collapsed ? 'lg:pl-16' : 'lg:pl-[232px]')}>
        <header className="glass-bar z-sticky sticky top-0 flex h-15 shrink-0 items-center gap-2 border-b border-line pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-5 lg:px-7">
          <IconButton icon="menu" label="Open navigation" className="max-md:hidden lg:hidden" onClick={() => setDrawer(true)} />
          <div className="max-md:hidden lg:hidden"><Brand compact /></div>
          <div className="md:hidden"><Brand /></div>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex lg:ml-0 ml-1">
            <span className="text-muted">{meta.section}</span>
            <Icon name="chevronRight" className="h-3.5 w-3.5 text-subtle" />
            <span className="truncate font-semibold text-fg" aria-current="page">{meta.page}</span>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            {location.pathname !== '/jobs/new' && (
              <span className="hidden md:block"><Button size="sm" onClick={() => navigate('/jobs/new')}><Icon name="plus" className="h-3.5 w-3.5" />New backup</Button></span>
            )}
            <Menu
              label="Theme"
              triggerClassName="h-9 w-9 touch:h-11 touch:w-11 rounded-lg text-muted hover:bg-hover-strong hover:text-fg"
              trigger={<Icon name={THEME_ICON[pref]} className="h-4 w-4" />}
              items={(['system', 'light', 'dark'] as const).map((t) => ({ label: t === 'system' ? 'System' : t === 'light' ? 'Light' : 'Dark', icon: THEME_ICON[t], checked: pref === t, onSelect: () => setPref(t) }))}
            />
            <Menu
              label="Account"
              triggerClassName="h-9 touch:h-11 touch:min-w-11 gap-2 rounded-lg pl-1 pr-1.5 text-sm text-fg hover:bg-hover-strong"
              trigger={<>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold uppercase text-accent-text" aria-hidden>{username.slice(0, 1) || '?'}</span>
                <span className="hidden max-w-32 truncate md:inline">{username}</span>
                <Icon name="chevronDown" className="hidden h-3.5 w-3.5 text-muted md:block" />
              </>}
              header={<><p className="text-xs text-muted">Signed in as</p><p className="truncate text-sm font-medium">{username}</p></>}
              items={[
                { label: 'Security', icon: 'shield', onSelect: () => navigate('/security') },
                { label: 'Preferences', icon: 'preferences', onSelect: () => navigate('/preferences') },
                'separator',
                { label: 'Log out', icon: 'logout', onSelect: () => logout.mutate() },
              ]}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1600px] flex-1 pb-[calc(var(--tabbar)+1.5rem)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-5 outline-none sm:px-7 sm:pt-8 md:pb-8">
          <AnimatedOutlet />
        </main>
      </div>
      <TabBar problems={problems} moreActive={drawer} onMore={() => setDrawer(true)} />
    </div>
  );
}

/** Phone navigation, within thumb reach. Hidden from the md breakpoint up. */
function TabBar({ problems, moreActive, onMore }: { problems: number; moreActive: boolean; onMore: () => void }) {
  const { pathname } = useLocation();
  const current = TABS.find((t) => (t.end || t.to === '/jobs/new' ? pathname === t.to : pathname !== '/jobs/new' && pathname.startsWith(t.to)))?.to;
  const item = 'relative flex h-16 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] transition-colors';
  return (
    <nav aria-label="Quick navigation" className="glass-strong z-sidebar fixed inset-x-0 bottom-0 flex rounded-none border-0! border-t! border-line! pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-none! md:hidden">
      {TABS.map((t) => {
        const on = t.to === current;
        return (
          <Link key={t.to} to={t.to} aria-current={on ? 'page' : undefined} aria-label={t.to === '/jobs/new' ? 'New backup' : undefined}
            className={cn(item, on ? 'font-semibold text-accent-text' : 'font-medium text-muted')}>
            <span className={cn('relative flex h-7 w-12 items-center justify-center rounded-full transition-colors', t.to === '/jobs/new' ? 'bg-accent text-accent-fg' : on && 'bg-accent-soft')}>
              <Icon name={t.icon} className="h-5 w-5" />
              {t.to === '/jobs' && problems > 0 && (
                <span className="absolute -top-1 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c45151] px-1 text-[10px] font-bold tabular-nums text-white" aria-label={`${problems} need attention`}>{problems}</span>
              )}
            </span>
            {t.label}
          </Link>
        );
      })}
      <button type="button" aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={moreActive} onClick={onMore} className={cn(item, !current ? 'font-semibold text-accent-text' : 'font-medium text-muted')}>
        <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', !current && 'bg-accent-soft')}><Icon name="menu" className="h-5 w-5" /></span>
        More
      </button>
    </nav>
  );
}

/**
 * The routed page, animated: the old page fades up and out, then the new one rises in.
 * `mode="wait"` keeps exactly one page in the DOM after the swap; the scroll reset happens once the
 * old page is gone so it doesn't jump while leaving. Motion follows the OS reduced-motion setting.
 */
function AnimatedOutlet() {
  const location = useLocation();
  const outlet = useOutlet();
  return (
    <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo(0, 0)}>
      <m.div
        key={location.pathname}
        className="stagger"
        initial={{ opacity: 0, y: 10, scale: 0.995 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.26, ease: [0.22, 0.8, 0.24, 1] } }}
        exit={{ opacity: 0, y: -6, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
      >
        <ErrorBoundary resetKey={location.pathname}>{outlet}</ErrorBoundary>
      </m.div>
    </AnimatePresence>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link to="/" className="tap flex items-center gap-2.5 rounded-lg" aria-label="GitVault overview">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_4px_12px_-4px_color-mix(in_srgb,var(--accent)_70%,transparent)]">
        <Icon name="vault" className="h-[18px] w-[18px]" />
      </span>
      {!compact && <span className="text-[16px] font-bold tracking-[-0.02em] text-fg">GitVault</span>}
    </Link>
  );
}

function SidebarNav({ collapsed, problems }: { collapsed?: boolean; problems: number }) {
  const { pathname } = useLocation();
  // One highlight for the whole nav: it glides from the previous page's item to the new one.
  const ind = useSlidingIndicator<HTMLElement>(pathname, 'a[aria-current="page"]');
  return (
    <nav ref={ind.ref} aria-label="Main" className={cn('relative flex-1 overflow-y-auto py-3', collapsed ? 'px-2' : 'px-3')}>
      <SlidingIndicator box={ind.box} animate={ind.animate} className="glass rounded-[10px] bg-accent-soft!">
        <span className={cn('absolute top-2 bottom-2 w-[3px] rounded-full bg-accent', collapsed ? '-left-2' : '-left-3')} />
      </SlidingIndicator>
      {NAV.map((g) => (
        <div key={g.section} className="mb-5 last:mb-0">
          {collapsed ? <div className="mx-2 mb-2 h-px bg-line first:hidden" aria-hidden /> : (
            <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">{g.section}</p>
          )}
          <ul className="space-y-0.5">
            {g.items.map((n) => {
              return (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    end={n.end ?? false}
                    title={collapsed ? n.label : undefined}
                    aria-label={collapsed ? n.label : undefined}
                    className={({ isActive: on }) => {
                      return cn(
                        'group relative flex h-9 touch:h-12 touch:text-[15px] items-center gap-2.5 rounded-[10px] text-[13.5px] transition-colors duration-200',
                        collapsed ? 'justify-center' : 'px-2.5',
                        on ? 'font-semibold text-fg' : 'font-medium text-muted hover:bg-hover hover:text-fg',
                      );
                    }}
                  >
                    {({ isActive: on }) => {
                      return <>
                        <Icon name={n.icon} className={cn('relative h-[17px] w-[17px] shrink-0 transition-colors', on ? 'text-accent-text' : 'text-subtle group-hover:text-fg')} />
                        {!collapsed && <span className="relative flex-1 truncate">{n.label}</span>}
                        {n.to === '/jobs' && problems > 0 && (
                          collapsed
                            ? <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger ring-2 ring-[var(--canvas)]" aria-label={`${problems} need attention`} />
                            : <span className="relative rounded-full bg-danger-soft px-1.5 text-[11px] font-semibold tabular-nums text-danger-text" title={`${problems} repositor${problems === 1 ? 'y needs' : 'ies need'} attention`}>{problems}</span>
                        )}
                      </>;
                    }}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function WorkerStatus({ healthy, lastBeatAt, compact }: { healthy: boolean; lastBeatAt: string | null; compact?: boolean }) {
  const text = `Backup worker ${healthy ? 'online' : 'offline'}`;
  const detail = lastBeatAt ? `Last heartbeat ${relativeTime(lastBeatAt)}` : 'No heartbeat yet';
  return (
    <Link to="/activity" title={`${text}. ${detail}.`}
      className={cn('flex h-10 items-center gap-2.5 rounded-[10px] text-[13px] transition-colors hover:bg-hover-strong', compact ? 'justify-center' : 'px-2.5')}>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
        {healthy && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-40 motion-reduce:hidden" />}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', healthy ? 'bg-success' : 'bg-danger')} />
      </span>
      {compact ? <span className="sr-only">{text}</span> : (
        <span className="min-w-0 leading-tight">
          <span className="block truncate font-medium text-fg">Worker {healthy ? 'online' : 'offline'}</span>
          <span className="block truncate text-[11.5px] text-muted">{detail}</span>
        </span>
      )}
    </Link>
  );
}

/** Mobile navigation: a modal side sheet (native dialog: focus trap, Escape, inert page behind). */
function MobileDrawer({ open, onClose, problems, worker }: { open: boolean; onClose: () => void; problems: number; worker?: { healthy: boolean; lastBeatAt: string | null } | undefined }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label="Navigation"
      onClose={onClose}
      // Backdrop, or any link: choosing the page you are already on must close the drawer too.
      onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).closest('a')) onClose(); }}
      className="m-0 h-dvh max-h-none w-[min(288px,85vw)] max-w-none bg-transparent p-0 open:flex lg:hidden"
    >
      {open && (
        <div className="glass-strong animate-sheet-in flex h-full w-full flex-col rounded-r-[20px] pb-[env(safe-area-inset-bottom)] text-fg">
          <div className="flex h-15 shrink-0 items-center justify-between border-b border-line px-4">
            <Brand />
            <IconButton icon="close" label="Close navigation" size="sm" onClick={onClose} />
          </div>
          <SidebarNav problems={problems} />
          {worker && <div className="border-t border-line p-2"><WorkerStatus healthy={worker.healthy} lastBeatAt={worker.lastBeatAt} /></div>}
        </div>
      )}
    </dialog>
  );
}

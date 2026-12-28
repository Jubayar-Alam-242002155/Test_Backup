import type { SVGProps } from 'react';
import {
  Activity, Archive, ChartColumn, Eye, GitCommitHorizontal, Timer, ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleDashed, CircleMinus, CirclePause, CircleX,
  Clock, Copy, Database, Download, Ellipsis, Folder, FolderGit2, GitBranch, History, Info, KeyRound, LayoutDashboard, Link2, ListChecks, Lock,
  LogOut, Menu, Monitor, Moon, PanelLeft, Pause, Pencil, Play, Plus, RefreshCw, Search, Server, Settings2, Shield, ShieldCheck, Sun, Trash2,
  TriangleAlert, User, Users, Vault, X, type LucideIcon,
} from 'lucide-react';

/**
 * App icons: Lucide (consistent 24px grid, 2px stroke) behind one name-based API, so call sites
 * don't depend on the library. Decorative by default (aria-hidden): label the parent control instead.
 */
const ICONS = {
  overview: LayoutDashboard,
  repo: FolderGit2,
  history: History,
  activity: Activity,
  policy: ListChecks,
  shield: Shield,
  shieldCheck: ShieldCheck,
  preferences: Settings2,
  key: KeyRound,
  search: Search,
  plus: Plus,
  edit: Pencil,
  trash: Trash2,
  logout: LogOut,
  close: X,
  play: Play,
  pause: Pause,
  archive: Archive,
  copy: Copy,
  check: Check,
  menu: Menu,
  more: Ellipsis,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  chevronDown: ChevronDown,
  arrowRight: ArrowRight,
  sidebar: PanelLeft,
  sun: Sun,
  moon: Moon,
  monitor: Monitor,
  folder: Folder,
  link: Link2,
  branch: GitBranch,
  database: Database,
  lock: Lock,
  download: Download,
  refresh: RefreshCw,
  info: Info,
  alert: TriangleAlert,
  checkCircle: CircleCheck,
  xCircle: CircleX,
  clock: Clock,
  pauseCircle: CirclePause,
  circleDashed: CircleDashed,
  minusCircle: CircleMinus,
  server: Server,
  view: Eye,
  chart: ChartColumn,
  commit: GitCommitHorizontal,
  timer: Timer,
  vault: Vault,
  user: User,
  users: Users,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS | 'github';

/** GitHub mark (Lucide ships no brand icons). Filled, sized like the stroke icons. */
function GithubMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 1.5a10.5 10.5 0 0 0-3.32 20.46c.53.1.72-.23.72-.5v-1.8c-2.92.63-3.54-1.4-3.54-1.4-.48-1.22-1.17-1.54-1.17-1.54-.95-.65.08-.64.08-.64 1.05.08 1.6 1.08 1.6 1.08.94 1.6 2.46 1.14 3.06.87.1-.68.37-1.14.66-1.4-2.33-.27-4.78-1.17-4.78-5.2 0-1.14.41-2.08 1.08-2.81-.11-.27-.47-1.34.1-2.79 0 0 .88-.28 2.88 1.07a9.9 9.9 0 0 1 5.24 0c2-1.35 2.88-1.07 2.88-1.07.57 1.45.21 2.52.1 2.79.67.73 1.08 1.67 1.08 2.81 0 4.04-2.46 4.93-4.8 5.19.38.33.71.97.71 1.96v2.9c0 .28.19.61.73.5A10.5 10.5 0 0 0 12 1.5z" />
    </svg>
  );
}

export function Icon({ name, className, ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  const cls = className ?? 'h-4 w-4 shrink-0';
  if (name === 'github') return <GithubMark aria-hidden focusable="false" className={cls} {...rest} />;
  const C = ICONS[name];
  return <C aria-hidden focusable="false" strokeWidth={1.9} absoluteStrokeWidth={false} className={cls} {...(rest as object)} />;
}

import type { JobHealth, JobSummary, RunState } from '@gitvault/contracts';
import { RUN_STATE } from '../lib/format';
import { cn } from '../lib/cn';
import { Icon, type IconName } from './icons';
import { Spinner, TONE_SOFT, type Tone } from './ui';

/**
 * One status vocabulary for repositories across the app. Every status has a distinct icon and label,
 * so it never depends on colour alone, and a one-line explanation (shown as the tooltip).
 */
export type RepoStatus = 'backing_up' | 'pending' | 'healthy' | 'warning' | 'attention' | 'failed' | 'stale' | 'paused' | 'never';

export const REPO_STATUS: Record<RepoStatus, { label: string; tone: Tone; icon: IconName | 'spinner'; hint: string }> = {
  backing_up: { label: 'Backing up', tone: 'info', icon: 'spinner', hint: 'A backup is running now.' },
  pending: { label: 'Pending', tone: 'info', icon: 'clock', hint: 'A backup is queued and starts when the worker is free.' },
  healthy: { label: 'Healthy', tone: 'success', icon: 'checkCircle', hint: 'The latest backup succeeded and the schedule is on time.' },
  warning: { label: 'Warning', tone: 'warning', icon: 'alert', hint: 'Backed up, but something needs a look (for example Git LFS files are not included).' },
  attention: { label: 'Needs attention', tone: 'danger', icon: 'alert', hint: 'A branch could not be fast-forwarded. The backup was left untouched; open the latest run for what to do.' },
  failed: { label: 'Failed', tone: 'danger', icon: 'xCircle', hint: 'Recent backups failed. Open the latest run for the error.' },
  stale: { label: 'Overdue', tone: 'warning', icon: 'clock', hint: 'No successful backup for longer than the schedule expects.' },
  paused: { label: 'Paused', tone: 'neutral', icon: 'pauseCircle', hint: 'Scheduled backups are turned off for this repository.' },
  never: { label: 'Never backed up', tone: 'neutral', icon: 'circleDashed', hint: 'No backup has run yet.' },
};

const HEALTH_TO_STATUS: Record<JobHealth, RepoStatus> = {
  healthy: 'healthy', warning: 'warning', needs_attention: 'attention', failing: 'failed', stale: 'stale', never_run: 'never', disabled: 'paused',
};

/** A running or queued backup wins over the stored health, so the list reflects what is happening now. */
export function repoStatus(j: Pick<JobSummary, 'health' | 'lastRun'>): RepoStatus {
  if (j.lastRun?.state === 'running') return 'backing_up';
  if (j.lastRun?.state === 'queued') return 'pending';
  return HEALTH_TO_STATUS[j.health];
}

export const PROBLEM_STATUSES: ReadonlySet<RepoStatus> = new Set(['attention', 'failed', 'stale', 'warning']);

function StatusChip({ tone, icon, label, hint, className }: { tone: Tone; icon: IconName | 'spinner'; label: string; hint?: string; className?: string }) {
  return (
    <span title={hint} className={cn('inline-flex h-6 max-w-full items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium', TONE_SOFT[tone], className)}>
      {icon === 'spinner' ? <Spinner className="h-3.5 w-3.5 shrink-0" /> : <Icon name={icon} className="h-3.5 w-3.5 shrink-0" />}
      <span className="truncate">{label}</span>
    </span>
  );
}

export function RepoStatusBadge({ status, className }: { status: RepoStatus; className?: string }) {
  const s = REPO_STATUS[status];
  return <StatusChip tone={s.tone} icon={s.icon} label={s.label} hint={s.hint} className={className} />;
}

/** Back-compat helper for places that only have the stored health. */
export function HealthBadge({ health }: { health: JobHealth }) {
  return <RepoStatusBadge status={HEALTH_TO_STATUS[health]} />;
}

const RUN_ICON: Record<RunState, IconName | 'spinner'> = {
  queued: 'clock', running: 'spinner', succeeded: 'checkCircle', succeeded_with_warnings: 'alert', needs_attention: 'alert',
  failed: 'xCircle', retrying: 'refresh', interrupted: 'minusCircle', cancelled: 'minusCircle',
};
const RUN_TONE: Record<RunState, Tone> = {
  queued: 'info', running: 'info', succeeded: 'success', succeeded_with_warnings: 'warning', needs_attention: 'danger',
  failed: 'danger', retrying: 'warning', interrupted: 'warning', cancelled: 'neutral',
};

export function RunStateBadge({ state }: { state: RunState }) {
  return <StatusChip tone={RUN_TONE[state]} icon={RUN_ICON[state]} label={RUN_STATE[state].label} />;
}

/** Just the icon, coloured by tone, for dense lists (the row text carries the label). */
export function RunStateIcon({ state, className }: { state: RunState; className?: string }) {
  const icon = RUN_ICON[state];
  const color = { info: 'text-info', success: 'text-success', warning: 'text-warning', danger: 'text-danger-text', neutral: 'text-muted', accent: 'text-accent-text' }[RUN_TONE[state]];
  return (
    <span className={cn('inline-flex shrink-0', color, className)} role="img" aria-label={RUN_STATE[state].label} title={RUN_STATE[state].label}>
      {icon === 'spinner' ? <Spinner className="h-4 w-4" /> : <Icon name={icon} className="h-4 w-4" />}
    </span>
  );
}

export const runTone = (s: RunState): Tone => RUN_TONE[s];

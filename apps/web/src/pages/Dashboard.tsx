import { Link } from 'react-router';
import type { JobSummary, RunSummary } from '@gitvault/contracts';
import { BarChart, bucketByDay, OUTCOME_SERIES, ShareBar } from '../components/charts';
import { DashboardGrid, type DashboardLayout } from '../components/dashboard-grid';
import { Icon } from '../components/icons';
import { JobTable } from '../components/JobTable';
import { PROBLEM_STATUSES, REPO_STATUS, repoStatus, RepoStatusBadge, RunStateIcon } from '../components/status';
import { Alert, Card, Empty, ErrorState, LinkButton, Metric, PageHeader, SkeletonRows } from '../components/ui';
import { cn } from '../lib/cn';
import { countdown, dateTime, describeSchedule, relativeTime, TRIGGER_TEXT } from '../lib/format';
import { useDashboard, useRuns } from '../lib/queries';

function runSummaryText(r: RunSummary): string {
  if (r.error) return r.error.message;
  if (r.state === 'queued') return 'Waiting for the worker';
  if (r.state === 'running') return 'Copying branches…';
  if (r.branchesTotal != null) {
    const n = r.commitsAdded ?? 0;
    return n > 0 ? `${n} new commit${n === 1 ? '' : 's'} backed up` : 'Already up to date';
  }
  return '';
}

function RecentActivity({ runs }: { runs: RunSummary[] }) {
  if (runs.length === 0) {
    return <Empty title="No backups have run yet" icon="history" compact>Runs appear here as soon as a backup starts.</Empty>;
  }
  return (
    <ul className="divide-y divide-line">
      {runs.map((r) => (
        <li key={r.id}>
          <Link to={`/runs/${r.ref}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover sm:px-5">
            <RunStateIcon state={r.state} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-fg">{r.jobName}</p>
              <p className={cn('truncate text-xs', r.error ? 'text-danger-text' : 'text-muted')}>
                <span className="text-muted">{TRIGGER_TEXT[r.trigger]} · </span>{runSummaryText(r)}
              </p>
            </div>
            <span className="shrink-0 text-right text-xs text-muted" title={dateTime(r.startedAt ?? r.queuedAt)}>{relativeTime(r.startedAt ?? r.queuedAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function NeedsAttention({ jobs }: { jobs: JobSummary[] }) {
  if (jobs.length === 0) {
    return <Empty title="Nothing needs attention" icon="checkCircle" compact>Every repository's last backup succeeded on schedule.</Empty>;
  }
  return (
    <ul className="divide-y divide-line">
      {jobs.map((j) => {
        const s = repoStatus(j);
        return (
          <li key={j.id}>
            <Link to={`/jobs/${j.ref}`} className="block space-y-1 px-4 py-3 transition-colors hover:bg-hover sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-semibold text-fg">{j.name}</span>
                <RepoStatusBadge status={s} className="shrink-0" />
              </div>
              <p className="line-clamp-2 text-xs text-muted">{REPO_STATUS[s].hint}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The next scheduled backups, soonest first. */
function Upcoming({ jobs }: { jobs: JobSummary[] }) {
  const next = jobs.filter((j) => j.enabled && j.nextRunAt).sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!)).slice(0, 6);
  if (next.length === 0) {
    return <Empty title="Nothing scheduled" icon="clock" compact>Active repositories with a schedule show their next backup here.</Empty>;
  }
  return (
    <ol className="divide-y divide-line">
      {next.map((j, i) => (
        <li key={j.id}>
          <Link to={`/jobs/${j.ref}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover sm:px-5">
            <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-xs font-bold tabular-nums',
              i === 0 ? 'bg-accent text-accent-fg' : 'bg-sunken text-muted')}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-fg">{j.name}</p>
              <p className="truncate text-xs text-muted">{describeSchedule(j.schedule)} · {j.branchCount} branch{j.branchCount === 1 ? '' : 'es'}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className={cn('text-sm font-semibold tabular-nums', i === 0 ? 'text-accent-text' : 'text-fg')}>{countdown(j.nextRunAt)}</p>
              <p className="text-[11px] text-muted">{new Date(j.nextRunAt!).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</p>
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}

const fmt = (n: number) => n.toLocaleString();

/** Default arrangement; the owner can drag panels anywhere (saved in this browser). */
const DEFAULT_LAYOUT: DashboardLayout = [['kpis'], ['runs', 'upcoming'], ['commits', 'attention'], ['activity', 'outcomes'], ['repos']];

export function DashboardPage() {
  const q = useDashboard();
  const runs = useRuns({ limit: 10 });

  if (q.isError) {
    return <Card><ErrorState title="Could not load the overview" error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>;
  }
  const d = q.data;
  const jobs = d?.jobs ?? [];
  const problems = jobs.filter((j) => PROBLEM_STATUSES.has(repoStatus(j)));
  const protectedCount = jobs.filter((j) => j.lastSuccessAt).length;
  const latest = jobs.filter((j) => j.lastSuccessAt).sort((a, b) => b.lastSuccessAt!.localeCompare(a.lastSuccessAt!))[0];
  const runItems = runs.data?.items ?? [];
  const stats = d?.stats;
  const days = stats ? bucketByDay(stats.recent, stats.days) : [];
  const recent = stats?.recent ?? [];
  const okRecent = recent.filter((r) => r.state === 'succeeded' || r.state === 'succeeded_with_warnings').length;
  const commitsRecent = days.reduce((n, b) => n + b.commits, 0);
  const paused = jobs.filter((j) => !j.enabled).length;
  const nextJob = jobs.filter((j) => j.enabled && j.nextRunAt).sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!))[0];
  const live = stats ? stats.totals.running + stats.totals.queued : 0;
  const outcomeParts = OUTCOME_SERIES.map((o) => ({ key: o.key, name: o.name, color: o.color, n: recent.filter((r) => o.states.includes(r.state)).length }));

  return (
    <>
      <PageHeader
        title="Overview"
        description="Are your backups safe right now? Live status of every repository GitVault protects."
        actions={<LinkButton to="/jobs/new" className="sm:hidden"><Icon name="plus" className="h-4 w-4" />New backup</LinkButton>}
      />

      {d && d.banners.length > 0 && (
        <div className="mb-5 space-y-2">
          {d.banners.map((b, i) => (
            <Alert key={i} kind={b.kind === 'CREDENTIAL_EXPIRING' || b.kind === 'DISK_LOW' ? 'warn' : 'error'}
              action={b.link ? <Link to={b.link} className="text-[13px] font-medium text-fg underline underline-offset-2">Review</Link> : undefined}>
              {b.message}
            </Alert>
          ))}
        </div>
      )}

      <DashboardGrid storageKey="gitvault-dashboard-layout" defaultLayout={DEFAULT_LAYOUT} widgets={[
        { id: 'kpis', title: 'Key figures', weight: 4, minWidth: 640, node: (
      <Card flush className="overflow-hidden">
        {!d || !stats ? <div className="grid grid-cols-2 gap-4 p-5 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="space-y-2"><div className="skeleton h-3 w-24 rounded" /><div className="skeleton h-5 w-16 rounded" /></div>)}</div> : (
          <div className="hairline-grid grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4">
            <Metric
              icon="activity"
              label="System health"
              value={!d.worker.healthy ? 'Worker offline' : problems.length > 0 ? 'Degraded' : 'Operational'}
              tone={!d.worker.healthy ? 'danger' : problems.length > 0 ? 'warning' : 'success'}
              sub={d.worker.lastBeatAt ? `Worker heartbeat ${relativeTime(d.worker.lastBeatAt)}` : 'No worker heartbeat yet'}
            />
            <Metric icon="repo" label="Repositories" value={<>{d.counts.jobs - paused}<span className="text-sm font-medium text-muted"> active</span></>}
              sub={`${paused} paused · ${stats.archivedJobs} archived · ${protectedCount} protected`} />
            <Metric icon="refresh" label="Running now" value={<>{stats.totals.running}<span className="text-sm font-medium text-muted"> running</span></>}
              sub={stats.totals.queued > 0 ? `${stats.totals.queued} waiting in the queue` : live === 0 ? 'The worker is idle' : 'Nothing waiting'} />
            <Metric icon="clock" label="Next backup" value={nextJob ? countdown(nextJob.nextRunAt) : 'None scheduled'}
              sub={nextJob ? <span title={dateTime(nextJob.nextRunAt)}>{nextJob.name}</span> : 'Turn on a schedule to back up automatically'} />
            <Metric icon="checkCircle" label="Last successful backup" value={latest ? relativeTime(latest.lastSuccessAt) : 'None yet'} sub={latest ? <span title={dateTime(latest.lastSuccessAt)}>{latest.name}</span> : 'Run a backup to start'} />
            <Metric icon="branch" label={`Commits backed up (${stats.days} days)`} value={fmt(commitsRecent)} sub={`${fmt(stats.totals.commitsAdded)} in all kept history`} />
            <Metric icon="shieldCheck" label={`Success rate (${stats.days} days)`} value={recent.length ? `${Math.round((okRecent / recent.length) * 100)}%` : '—'}
              tone={recent.length && okRecent < recent.length ? 'warning' : recent.length ? 'success' : undefined}
              sub={`${fmt(okRecent)} of ${fmt(recent.length)} run${recent.length === 1 ? "" : "s"} · ${fmt(stats.totals.runs)} in history`} />
            <Metric icon="alert" label="Needs attention" value={problems.length} tone={problems.length > 0 ? 'danger' : undefined}
              sub={problems.length > 0 ? 'See the list below' : 'All repositories are fine'} />
          </div>
        )}
      </Card>
        ) },
        { id: 'runs', title: 'Backups per day', weight: 2, minWidth: 460, node: (
        <Card title="Backups per day" description={stats ? `Finished runs by outcome, last ${stats.days} days` : undefined}>
          {!stats ? <div className="skeleton h-44 rounded-xl" /> : <BarChart label="Backups per day by outcome" data={days} series={OUTCOME_SERIES}
            value={(b, k) => b[k as 'ok' | 'other' | 'bad']} unit={(n) => `${n} run${n === 1 ? '' : 's'}`} />}
        </Card>
        ) },
        { id: 'upcoming', title: 'Upcoming backups', weight: 1, minWidth: 300, node: (
        <Card flush title="Upcoming backups" description="Next scheduled runs">
          {!d ? <SkeletonRows rows={3} /> : <Upcoming jobs={jobs} />}
        </Card>
        ) },
        { id: 'commits', title: 'Commits backed up per day', weight: 2, minWidth: 460, node: (
        <Card title="Commits backed up per day" description="New commits copied to your backups">
          {!stats ? <div className="skeleton h-44 rounded-xl" /> : <BarChart label="Commits backed up per day" data={days}
            series={[{ key: 'commits', name: 'Commits backed up', color: 'var(--chart-commits)' }]}
            value={(b) => b.commits} unit={(n) => `${fmt(n)} commit${n === 1 ? '' : 's'}`} />}
        </Card>
        ) },
        { id: 'attention', title: 'Needs attention', weight: 1, minWidth: 300, node: (
        <Card flush title="Needs attention" description={problems.length ? `${problems.length} repositor${problems.length === 1 ? 'y' : 'ies'}` : undefined}>
          {!d ? <SkeletonRows rows={2} /> : <NeedsAttention jobs={problems} />}
        </Card>
        ) },
        { id: 'activity', title: 'Recent backup activity', weight: 2, minWidth: 460, node: (
        <Card flush title="Recent backup activity" description="The latest runs across all repositories"
          actions={<Link to="/runs" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">Full history<Icon name="arrowRight" className="h-3.5 w-3.5" /></Link>}>
          {runs.isPending ? <SkeletonRows rows={6} /> : runs.isError ? <ErrorState error={runs.error} onRetry={() => void runs.refetch()} /> : <RecentActivity runs={runItems.slice(0, 8)} />}
        </Card>
        ) },
        { id: 'outcomes', title: 'Backup outcomes', weight: 1, minWidth: 300, node: (
        <Card title="Backup outcomes" description={stats ? `${fmt(recent.length)} finished run${recent.length === 1 ? '' : 's'}, last ${stats.days} days` : undefined}>
          {!stats ? <div className="skeleton h-24 rounded" /> : recent.length === 0 ? <p className="text-sm text-muted">No finished runs in this period.</p> : <ShareBar parts={outcomeParts} total={recent.length} />}
        </Card>
        ) },
        { id: 'repos', title: 'Repositories', weight: 4, minWidth: 640, node: (
      <Card flush title="Repositories" description="Every backup job and its current state"
        actions={<Link to="/jobs" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline">Manage<Icon name="arrowRight" className="h-3.5 w-3.5" /></Link>}>
        {!d ? <SkeletonRows rows={3} /> : jobs.length === 0 ? (
          <Empty title="No repositories are backed up yet" icon="repo"
            action={<LinkButton to="/jobs/new"><Icon name="plus" className="h-4 w-4" />Create your first backup</LinkButton>}>
            Back up a folder on this computer with your own git login, or a GitHub repository with a token from <Link to="/credentials" className="font-medium text-accent-text underline underline-offset-2">GitHub accounts</Link>.
          </Empty>
        ) : <JobTable jobs={jobs} compact />}
      </Card>
        ) },
      ]} />
    </>
  );
}

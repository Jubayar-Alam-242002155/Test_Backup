import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { JobSummary } from '@gitvault/contracts';
import { api, errorMessage } from '../lib/api';
import { cn } from '../lib/cn';
import { dateTime, describeSchedule, relativeTime, WARNING_TEXT } from '../lib/format';
import { DeleteJobModal } from './DeleteJobModal';
import { Icon, type IconName } from './icons';
import { repoStatus, RepoStatusBadge } from './status';
import { useToast } from './toast';
import { Badge, Button, DataTable, PathText, Td } from './ui';

export const REPO_KIND: Record<JobSummary['source']['kind'], { label: string; icon: IconName }> = {
  github: { label: 'GitHub', icon: 'github' },
  local: { label: 'Local folder', icon: 'folder' },
  git: { label: 'Git URL', icon: 'link' },
};

/** Queues a manual backup; feedback arrives as a toast. */
export function useRunNow() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (jobId: number) => api.post<{ created: boolean }>(`/jobs/${jobId}/runs`),
    onSuccess: (r) => toast.success(r.created ? 'Backup queued. It starts as soon as the worker is free.' : 'A backup for this repository is already queued.'),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => { void qc.invalidateQueries(); },
  });
}

const iconLink = 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover-strong hover:text-fg';
const iconDanger = 'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger-text';

function Branches({ j }: { j: JobSummary }) {
  // `?? []`: tolerate an older server that doesn't send branch names yet.
  const names = j.branches ?? [];
  const [first, ...rest] = names;
  if (!first) return <span className="text-muted">{j.branchCount ? `${j.branchCount} branch${j.branchCount === 1 ? '' : 'es'}` : '—'}</span>;
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={names.join(', ')}>
      <Icon name="branch" className="h-3.5 w-3.5 shrink-0 text-subtle" />
      <span className="min-w-0 truncate font-mono text-[12.5px] text-fg">{first}</span>
      {rest.length > 0 && <span className="shrink-0 rounded bg-sunken px-1 text-[11px] font-medium tabular-nums text-muted">+{rest.length}</span>}
    </span>
  );
}

function Warnings({ j }: { j: JobSummary }) {
  if (j.warnings.length === 0) return null;
  const text = j.warnings.map((w) => WARNING_TEXT[w] ?? w).join('\n');
  return <span className="inline-flex shrink-0 text-warning" role="img" aria-label={`Warnings: ${text}`} title={text}><Icon name="alert" className="h-3.5 w-3.5" /></span>;
}

function RowActions({ j, onDelete, runNow }: { j: JobSummary; onDelete: () => void; runNow: ReturnType<typeof useRunNow> }) {
  const active = j.lastRun?.state === 'queued' || j.lastRun?.state === 'running';
  const why = j.archived ? 'Archived' : !j.enabled ? 'Paused: resume it on its page first' : active ? 'A backup is already in progress' : undefined;
  return (
    <div className="flex items-center justify-end gap-0.5">
      {!j.archived && (
        <Button size="sm" variant="secondary" className="mr-1" disabled={!!why} title={why ?? `Back up ${j.name} now`} aria-label={`Run backup now for ${j.name}`}
          loading={runNow.isPending && runNow.variables === j.id} onClick={() => runNow.mutate(j.id)}>
          {!(runNow.isPending && runNow.variables === j.id) && <Icon name="play" className="h-3 w-3" />}Run
        </Button>
      )}
      <Link to={`/jobs/${j.ref}`} className={iconLink} aria-label={`View details of ${j.name}`} title="View details"><Icon name="view" /></Link>
      {!j.archived && (
        <Link to={`/jobs/${j.ref}?edit=1`} className={iconLink} aria-label={`Edit ${j.name}`} title="Edit"><Icon name="edit" /></Link>
      )}
      <button type="button" className={iconDanger} aria-label={`Delete ${j.name}`} title="Delete" onClick={onDelete}><Icon name="trash" /></button>
    </div>
  );
}

/**
 * Repositories under backup. Desktop: a fixed-layout table where long paths truncate (full value on
 * hover, copy button). Small screens: stacked cards with the same data and actions.
 */
export function JobTable({ jobs, compact }: { jobs: JobSummary[]; compact?: boolean }) {
  const runNow = useRunNow();
  const [deleting, setDeleting] = useState<JobSummary | null>(null);

  return (
    <>
      <div className="hidden md:block">
        <DataTable
          label="Repositories"
          minWidth={compact ? 880 : 1080}
          columns={[
            { label: 'Repository', width: compact ? '24%' : '19%' },
            { label: 'Source', width: compact ? '26%' : '21%' },
            ...(compact ? [] : [{ label: 'Destination', width: '19%' }]),
            { label: 'Branch', width: compact ? '16%' : '12%' },
            { label: 'Last backup', width: '120px' },
            { label: 'Status', width: '148px' },
            { label: <span className="sr-only">Actions</span>, width: '176px', align: 'right' as const },
          ]}
        >
          {jobs.map((j) => (
            <tr key={j.id} className="group transition-colors hover:bg-hover">
              <Td>
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link to={`/jobs/${j.ref}`} className="min-w-0 truncate font-semibold text-fg hover:text-accent-text hover:underline" title={j.name}>{j.name}</Link>
                  <Warnings j={j} />
                  {j.archived && <Badge>Archived</Badge>}
                </div>
                <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted">
                  <Icon name={REPO_KIND[j.source.kind].icon} className="h-3 w-3 shrink-0" />
                  <span className="truncate">{j.enabled ? describeSchedule(j.schedule) : 'Schedule paused'}</span>
                </div>
              </Td>
              <Td><PathText value={j.source.fullName} label="source path" strong /></Td>
              {!compact && (
                <Td>
                  <div className="flex min-w-0 items-center gap-1.5">
                    <PathText value={j.destination.fullName} label="destination" />
                    {j.destination.ownership === 'shared' && <Badge tone="info" title="You are a collaborator: backups go to gitvault/* branches only">shared</Badge>}
                  </div>
                </Td>
              )}
              <Td><Branches j={j} /></Td>
              <Td>
                <span className="block truncate text-fg" title={j.lastSuccessAt ? dateTime(j.lastSuccessAt) : 'No successful backup yet'}>{j.lastSuccessAt ? relativeTime(j.lastSuccessAt) : 'Never'}</span>
                <span className="block truncate text-xs text-muted" title={j.nextRunAt ? `Next run ${dateTime(j.nextRunAt)}` : undefined}>{j.enabled && j.nextRunAt ? `Next ${relativeTime(j.nextRunAt)}` : j.enabled ? '—' : 'Paused'}</span>
              </Td>
              <Td>
                {j.lastRun ? <Link to={`/runs/${j.lastRun.ref}`} className="inline-flex max-w-full rounded-md" title="Open the latest run"><RepoStatusBadge status={repoStatus(j)} /></Link> : <RepoStatusBadge status={repoStatus(j)} />}
              </Td>
              <Td><RowActions j={j} runNow={runNow} onDelete={() => setDeleting(j)} /></Td>
            </tr>
          ))}
        </DataTable>
      </div>

      <ul className="divide-y divide-line md:hidden" aria-label="Repositories">
        {jobs.map((j) => (
          <li key={j.id} className="space-y-2.5 px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link to={`/jobs/${j.ref}`} className="min-w-0 truncate font-semibold text-fg hover:underline">{j.name}</Link>
                  <Warnings j={j} />
                </div>
                <p className="mt-0.5 text-xs text-muted">{j.lastSuccessAt ? `Backed up ${relativeTime(j.lastSuccessAt)}` : 'Never backed up'} · {j.branchCount} branch{j.branchCount === 1 ? '' : 'es'}</p>
              </div>
              <RepoStatusBadge status={repoStatus(j)} className="shrink-0" />
            </div>
            <div className="space-y-1 rounded-lg bg-sunken px-2.5 py-2">
              <PathText value={j.source.fullName} label="source path" strong />
              <div className="flex min-w-0 items-center gap-1.5">
                <Icon name="arrowRight" className="h-3 w-3 shrink-0 text-subtle" />
                <PathText value={j.destination.fullName} label="destination" />
              </div>
            </div>
            <div className={cn('flex justify-end')}><RowActions j={j} runNow={runNow} onDelete={() => setDeleting(j)} /></div>
          </li>
        ))}
      </ul>

      {deleting && <DeleteJobModal job={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}

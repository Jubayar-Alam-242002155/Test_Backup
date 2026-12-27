import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { JobSummary } from '@gitvault/contracts';
import { api, errorMessage } from '../lib/api';
import { describeSchedule, relativeTime, WARNING_TEXT } from '../lib/format';
import { HealthBadge, RunStateBadge } from './status';
import { DeleteJobModal } from './DeleteJobModal';
import { Icon } from './icons';
import { Badge, Button, Table, Td } from './ui';

const iconBtn = 'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white';

export function useRunNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (jobId: number) => api.post<{ created: boolean }>(`/jobs/${jobId}/runs`),
    onSettled: () => { void qc.invalidateQueries(); },
    onError: (e) => alert(errorMessage(e)),
  });
}

export function JobTable({ jobs }: { jobs: JobSummary[] }) {
  const runNow = useRunNow();
  const [deleting, setDeleting] = useState<JobSummary | null>(null);
  return (
    <>
    <Table head={['Job', 'Health', 'Last success', 'Last run', 'Next run', <span key="a" className="sr-only">Actions</span>]}>
      {jobs.map((j) => {
        const active = j.lastRun?.state === 'queued' || j.lastRun?.state === 'running';
        return (
          <tr key={j.id} className="transition-colors hover:bg-white/40 dark:hover:bg-white/5">
            <Td>
              <Link to={`/jobs/${j.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{j.name}</Link>
              <div className="mt-0.5 break-all font-mono text-xs text-slate-600 dark:text-slate-400">
                {j.source.fullName} → {j.destination.fullName}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge>{j.branchCount} branch{j.branchCount === 1 ? '' : 'es'}</Badge>
                {j.destination.ownership === 'shared' && <Badge tone="blue">shared destination</Badge>}
                {j.warnings.map((w) => <Badge key={w} tone="amber">{WARNING_TEXT[w]?.split(':')[0] ?? w}</Badge>)}
              </div>
            </Td>
            <Td><HealthBadge health={j.health} /></Td>
            <Td className="whitespace-nowrap text-slate-600 dark:text-slate-400">{relativeTime(j.lastSuccessAt)}</Td>
            <Td>{j.lastRun ? <Link to={`/runs/${j.lastRun.id}`}><RunStateBadge state={j.lastRun.state} /></Link> : <span className="text-slate-600 dark:text-slate-400">—</span>}</Td>
            <Td className="whitespace-nowrap text-slate-600 dark:text-slate-400">
              {j.enabled ? relativeTime(j.nextRunAt) : 'Disabled'}
              <div className="text-xs text-slate-600 dark:text-slate-400">{describeSchedule(j.schedule)}</div>
            </Td>
            <Td className="text-right">
              <div className="flex items-center justify-end gap-1">
                {!j.archived && (
                  <Button size="sm" variant="secondary" disabled={active || !j.enabled} title={j.enabled ? undefined : 'Enable the job first'} loading={runNow.isPending && runNow.variables === j.id} onClick={() => runNow.mutate(j.id)}>
                    <Icon name="play" className="h-3.5 w-3.5" />{active ? 'Running' : 'Run now'}
                  </Button>
                )}
                {!j.archived && (
                  <Link to={`/jobs/${j.id}?edit=1`} className={iconBtn} aria-label={`Edit ${j.name}`} title="Edit">
                    <Icon name="edit" />
                  </Link>
                )}
                <button type="button" className={`${iconBtn} hover:!text-red-600 dark:hover:!text-red-400`} aria-label={`Delete ${j.name}`} title="Delete" onClick={() => setDeleting(j)}>
                  <Icon name="trash" />
                </button>
              </div>
            </Td>
          </tr>
        );
      })}
    </Table>
    {deleting && <DeleteJobModal job={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}

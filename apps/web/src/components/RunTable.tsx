import { Link } from 'react-router';
import type { RunSummary } from '@gitvault/contracts';
import { dateTime, duration, relativeTime, TRIGGER_TEXT } from '../lib/format';
import { RunStateBadge } from './status';
import { Table, Td } from './ui';

export function RunTable({ runs, showJob = true }: { runs: RunSummary[]; showJob?: boolean }) {
  return (
    <Table head={['Run', ...(showJob ? ['Job'] : []), 'State', 'Started', 'Duration', 'Result']}>
      {runs.map((r) => (
        <tr key={r.id} className="transition-colors hover:bg-white/40 dark:hover:bg-white/5">
          <Td>
            <Link to={`/runs/${r.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">#{r.id}</Link>
            <div className="text-xs text-slate-600 dark:text-slate-400">{TRIGGER_TEXT[r.trigger]}{r.attempt > 1 ? ` · attempt ${r.attempt}` : ''}</div>
          </Td>
          {showJob && <Td><Link to={`/jobs/${r.jobId}`} className="hover:underline">{r.jobName}</Link></Td>}
          <Td><RunStateBadge state={r.state} /></Td>
          <Td className="whitespace-nowrap" ><span title={dateTime(r.startedAt ?? r.queuedAt)}>{relativeTime(r.startedAt ?? r.queuedAt)}</span></Td>
          <Td className="whitespace-nowrap">{duration(r.durationMs)}</Td>
          <Td className="max-w-sm text-slate-600 dark:text-slate-400">
            {r.error ? <span className="text-red-700 dark:text-red-400">{r.error.message}</span>
              : r.branchesTotal != null ? `${r.branchesChanged ?? 0}/${r.branchesTotal} branches updated · ${r.commitsAdded ?? 0} new commit${r.commitsAdded === 1 ? '' : 's'}` : '—'}
          </Td>
        </tr>
      ))}
    </Table>
  );
}

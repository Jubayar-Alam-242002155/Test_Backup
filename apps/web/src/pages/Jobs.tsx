import { useMemo, useState } from 'react';
import type { JobSummary } from '@gitvault/contracts';
import { Icon } from '../components/icons';
import { JobTable } from '../components/JobTable';
import { PROBLEM_STATUSES, repoStatus } from '../components/status';
import { Button, Card, Check, Empty, ErrorState, FilterPills, LinkButton, PageHeader, SearchInput, SkeletonRows } from '../components/ui';
import { useJobs } from '../lib/queries';

type StatusFilter = 'all' | 'problems' | 'healthy' | 'paused';

const matchesStatus = (j: JobSummary, f: StatusFilter) => {
  const s = repoStatus(j);
  return f === 'all' || (f === 'problems' ? PROBLEM_STATUSES.has(s) : f === 'healthy' ? s === 'healthy' : !j.enabled);
};

/** Matches every word of the query against name, source, destination and branch names. */
function matchesSearch(j: JobSummary, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${j.name} ${j.source.fullName} ${j.destination.fullName} ${j.destination.ownership} ${(j.branches ?? []).join(' ')}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export function JobsPage() {
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const q = useJobs(archived);
  const all = useMemo(() => q.data ?? [], [q.data]);
  const shown = useMemo(() => all.filter((j) => matchesStatus(j, status) && matchesSearch(j, search)), [all, status, search]);
  const count = (f: StatusFilter) => all.filter((j) => matchesStatus(j, f)).length;
  const filtered = search.trim() !== '' || status !== 'all';

  return (
    <>
      <PageHeader
        title="Repositories"
        description="Each backup job copies selected branches of one repository, with full history, to a destination you control."
        actions={<LinkButton to="/jobs/new" className="sm:hidden"><Icon name="plus" className="h-4 w-4" />New backup</LinkButton>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, path, URL or branch" label="Search jobs" className="w-full sm:w-80" />
        <FilterPills
          label="Filter by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All', count: all.length },
            { value: 'problems', label: 'Problems', count: count('problems') },
            { value: 'healthy', label: 'Healthy', count: count('healthy') },
            { value: 'paused', label: 'Paused', count: count('paused') },
          ]}
        />
        <div className="ml-auto"><Check checked={archived} onChange={setArchived} label="Show archived" /></div>
      </div>
      <Card flush
        title={<span className="flex items-center gap-2">{archived ? 'All repositories' : 'Active repositories'}{q.data && <span className="text-[13px] font-normal tabular-nums text-muted">{filtered ? `${shown.length} of ${all.length}` : all.length}</span>}</span>}>
        {q.isPending ? <SkeletonRows rows={5} /> : q.isError ? <ErrorState title="Could not load repositories" error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
          : all.length === 0 ? (
            <Empty title="No repositories are backed up yet" icon="repo" action={<LinkButton to="/jobs/new"><Icon name="plus" className="h-4 w-4" />Create a backup</LinkButton>}>
              A backup copies chosen branches with their full Git history. It never force-pushes or deletes anything at the destination.
            </Empty>
          ) : shown.length === 0 ? (
            <Empty title="No jobs match" icon="search" action={<Button variant="secondary" size="sm" onClick={() => { setSearch(''); setStatus('all'); }}>Clear filters</Button>}>
              Nothing matches the current search and filter.
            </Empty>
          ) : <JobTable jobs={shown} />}
      </Card>
    </>
  );
}

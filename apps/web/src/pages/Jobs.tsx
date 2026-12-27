import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { JobSummary } from '@gitvault/contracts';
import { Icon } from '../components/icons';
import { JobTable } from '../components/JobTable';
import { Alert, Button, Card, Empty, FilterPills, Loading, PageHeader, SearchInput } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useJobs } from '../lib/queries';

type HealthFilter = 'all' | 'problems' | 'healthy' | 'disabled';

const PROBLEM = new Set(['needs_attention', 'failing', 'stale', 'warning']);
const matchesHealth = (j: JobSummary, f: HealthFilter) =>
  f === 'all' || (f === 'problems' ? PROBLEM.has(j.health) : f === 'healthy' ? j.health === 'healthy' : !j.enabled);

/** Matches every word of the query against name, source, destination and branch count. */
function matchesSearch(j: JobSummary, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${j.name} ${j.source.fullName} ${j.destination.fullName} ${j.destination.ownership}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export function JobsPage() {
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [health, setHealth] = useState<HealthFilter>('all');
  const q = useJobs(archived);
  const all = q.data ?? [];
  const shown = useMemo(() => all.filter((j) => matchesHealth(j, health) && matchesSearch(j, search)), [all, health, search]);
  const count = (f: HealthFilter) => all.filter((j) => matchesHealth(j, f)).length;

  return (
    <>
      <PageHeader
        title="Backup jobs"
        subtitle="Search, run, edit or delete your backups."
        actions={<Link to="/jobs/new" tabIndex={-1}><Button><Icon name="plus" />New backup job</Button></Link>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name, source or destination" label="Search jobs" className="min-w-64 flex-1" />
        <FilterPills
          label="Filter by health"
          value={health}
          onChange={setHealth}
          options={[
            { value: 'all', label: 'All', count: all.length },
            { value: 'problems', label: 'Problems', count: count('problems') },
            { value: 'healthy', label: 'Healthy', count: count('healthy') },
            { value: 'disabled', label: 'Disabled', count: count('disabled') },
          ]}
        />
        <label className="glass-subtle flex h-10 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
        </label>
      </div>
      <Card title={<span className="flex items-center gap-2">{archived ? 'All jobs' : 'Active jobs'}{q.data && <span className="text-sm font-normal text-slate-600 dark:text-slate-400">{shown.length === all.length ? all.length : `${shown.length} of ${all.length}`}</span>}</span>}>
        {q.isPending ? <Loading /> : q.isError ? <Alert kind="error">{errorMessage(q.error)}</Alert>
          : all.length === 0 ? (
            <Empty title="No backup jobs yet">
              <Link to="/jobs/new" className="mt-3 inline-block" tabIndex={-1}><Button><Icon name="plus" />Create a backup job</Button></Link>
            </Empty>
          ) : shown.length === 0 ? (
            <Empty title="No jobs match">
              <p>Try another search, or <button type="button" className="cursor-pointer font-medium text-brand-700 underline dark:text-brand-300" onClick={() => { setSearch(''); setHealth('all'); }}>clear the filters</button>.</p>
            </Empty>
          ) : <JobTable jobs={shown} />}
      </Card>
    </>
  );
}

import { Link } from 'react-router';
import { JobTable } from '../components/JobTable';
import { Icon } from '../components/icons';
import { Alert, Button, Card, Empty, Loading, PageHeader, StatTile } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useDashboard } from '../lib/queries';

export function DashboardPage() {
  const q = useDashboard();
  if (q.isPending) return <Loading />;
  if (q.isError) return <Alert kind="error" title="Could not load the dashboard">{errorMessage(q.error)}</Alert>;
  const d = q.data;

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Are my backups safe right now?" actions={<Link to="/jobs/new" tabIndex={-1}><Button><Icon name="plus" />New backup job</Button></Link>} />
      <div className="space-y-3">
        {d.banners.map((b, i) => (
          <Alert key={i} kind={b.kind === 'CREDENTIAL_EXPIRING' || b.kind === 'DISK_LOW' ? 'warn' : 'error'}>
            {b.message} {b.link && <Link to={b.link} className="font-medium underline">View</Link>}
          </Alert>
        ))}
      </div>
      <div className="my-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Jobs" value={d.counts.jobs} icon={<Icon name="jobs" className="h-4 w-4 opacity-60" />} />
        <StatTile label="Healthy" value={d.counts.healthy} {...(d.counts.healthy > 0 ? { tone: 'green' as const } : {})} />
        <StatTile label="Need attention" value={d.counts.needsAttention} {...(d.counts.needsAttention > 0 ? { tone: 'red' as const } : {})} />
        <StatTile label="Failing" value={d.counts.failing} {...(d.counts.failing > 0 ? { tone: 'red' as const } : {})} />
        <StatTile label="Stale" value={d.counts.stale} {...(d.counts.stale > 0 ? { tone: 'amber' as const } : {})} />
        <StatTile label="Running" value={d.counts.running} {...(d.counts.running > 0 ? { tone: 'blue' as const } : {})} />
      </div>
      <Card title="Backup jobs">
        {d.jobs.length === 0 ? (
          <Empty title="No backup jobs yet">
            <p>Add a GitHub token under <Link to="/credentials" className="underline">Credentials</Link>, then create your first job.</p>
            <Link to="/jobs/new" className="mt-4 inline-block"><Button>Create a backup job</Button></Link>
          </Empty>
        ) : (
          <JobTable jobs={d.jobs} />
        )}
      </Card>
    </>
  );
}

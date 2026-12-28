import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { AuditEntry } from '@gitvault/contracts';
import { RunTable } from '../components/RunTable';
import { Badge, Card, DataTable, DetailRow, Empty, ErrorState, PageHeader, SearchInput, SkeletonRows, Td } from '../components/ui';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { dateTime, relativeTime } from '../lib/format';
import { keys, useDashboard, useRuns } from '../lib/queries';

function WorkerCard() {
  const d = useDashboard();
  const w = d.data?.worker;
  return (
    <Card title="Backup worker" description="The background process that runs scheduled and manual backups">
      {d.isPending ? <div className="space-y-2"><div className="skeleton h-4 w-32 rounded" /><div className="skeleton h-4 w-48 rounded" /></div>
        : d.isError ? <ErrorState error={d.error} onRetry={() => void d.refetch()} />
        : w && (
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span className={cn('h-2.5 w-2.5 rounded-full', w.healthy ? 'bg-success' : 'bg-danger')} aria-hidden />
              <span className="text-base font-semibold text-fg">{w.healthy ? 'Online' : 'Offline'}</span>
              {!w.healthy && <Badge tone="danger" icon="alert">Backups are not running</Badge>}
            </div>
            <dl className="divide-y divide-line">
              <DetailRow label="Last heartbeat"><span title={dateTime(w.lastBeatAt)}>{w.lastBeatAt ? relativeTime(w.lastBeatAt) : 'Never'}</span></DetailRow>
              <DetailRow label="Version">{w.version ?? '—'}</DetailRow>
              <DetailRow label="Running now">{d.data!.counts.running}</DetailRow>
            </dl>
            {!w.healthy && <p className="text-[13px] text-muted">Start it with <code className="rounded bg-sunken px-1 py-0.5 text-[12px]">npm start</code> (or the worker container). Missed scheduled backups run once it is back.</p>}
          </div>
        )}
    </Card>
  );
}

function ActiveRuns() {
  const q = useRuns({ state: 'queued,running', limit: 20 }, true);
  return (
    <Card flush title="In progress" description="Queued and running backups, refreshed every few seconds">
      {q.isPending ? <SkeletonRows rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        : q.data.items.length === 0 ? <Empty title="Nothing is running" icon="checkCircle" compact>New runs appear here the moment they are queued.</Empty>
        : <RunTable runs={q.data.items} />}
    </Card>
  );
}

function AuditLog() {
  const q = useQuery({ queryKey: keys.audit, queryFn: () => api.get<{ items: AuditEntry[] }>('/audit?limit=100'), refetchInterval: 30_000 });
  const [search, setSearch] = useState('');
  const items = useMemo(() => {
    const t = search.trim().toLowerCase();
    return (q.data?.items ?? []).filter((a) => !t || `${a.action} ${a.targetType ?? ''} ${a.targetId ?? ''} ${a.ip ?? ''} ${a.details ? JSON.stringify(a.details) : ''}`.toLowerCase().includes(t));
  }, [q.data, search]);
  return (
    <Card flush title="Audit log" description="Security-relevant actions: sign-ins, token changes, job changes (latest 100)"
      actions={<SearchInput value={search} onChange={setSearch} placeholder="Filter entries" label="Filter audit log" className="w-full sm:w-64" />}>
      {q.isPending ? <SkeletonRows rows={6} /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        : items.length === 0 ? <Empty title={search ? 'No entries match' : 'No entries yet'} icon="search" compact />
        : (
          <>
          <ul className="divide-y divide-line md:hidden" aria-label="Audit log">
            {items.map((a) => (
              <li key={a.id} className="space-y-1 px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 break-all font-mono text-[13px] font-medium text-fg">{a.action}</span>
                  <span className="shrink-0 text-xs text-muted" title={dateTime(a.at)}>{relativeTime(a.at)}</span>
                </div>
                <p className="text-[13px] text-muted">{[a.targetType && `${a.targetType} #${a.targetId}`, a.ip].filter(Boolean).join(' · ') || '—'}</p>
                {a.details && <p className="line-clamp-3 break-all font-mono text-[12px] text-muted">{JSON.stringify(a.details)}</p>}
              </li>
            ))}
          </ul>
          <div className="hidden md:block"><DataTable label="Audit log" minWidth={760} columns={[
            { label: 'When', width: '200px' }, { label: 'Action', width: '24%' }, { label: 'Target', width: '120px' }, { label: 'IP', width: '120px' }, { label: 'Details', width: '40%' },
          ]}>
            {items.map((a) => {
              const details = a.details ? JSON.stringify(a.details) : '';
              return (
                <tr key={a.id} className="transition-colors hover:bg-hover">
                  <Td><span className="block truncate text-fg" title={dateTime(a.at)}>{dateTime(a.at)}</span></Td>
                  <Td><span className="block truncate font-mono text-[12.5px] text-fg" title={a.action}>{a.action}</span></Td>
                  <Td className="text-muted">{a.targetType ? <span className="block truncate">{a.targetType} #{a.targetId}</span> : '—'}</Td>
                  <Td><span className="block truncate font-mono text-[12.5px] text-muted">{a.ip ?? '—'}</span></Td>
                  <Td><span className="block truncate font-mono text-[12px] text-muted" title={details}>{details || '—'}</span></Td>
                </tr>
              );
            })}
          </DataTable></div>
          </>
        )}
    </Card>
  );
}

export function ActivityPage() {
  return (
    <>
      <PageHeader title="Activity monitor" description="What GitVault is doing right now, and a record of every security-relevant change." />
      <div className="space-y-5">
        <div className="grid items-start gap-5 xl:grid-cols-3">
          <WorkerCard />
          <div className="xl:col-span-2"><ActiveRuns /></div>
        </div>
        <AuditLog />
      </div>
    </>
  );
}

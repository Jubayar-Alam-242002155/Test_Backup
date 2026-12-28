import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { BranchResult, StepsResponse } from '@gitvault/contracts';
import { Icon } from '../components/icons';
import { RunStateBadge } from '../components/status';
import { useToast } from '../components/toast';
import { Alert, Badge, Button, Card, ErrorState, Metric, PageHeader, SkeletonRows, Table, Td, cn, type Tone } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { dateTime, duration, shortSha, TRIGGER_TEXT, WARNING_TEXT } from '../lib/format';
import { useRun } from '../lib/queries';

const ACTION: Record<BranchResult['action'], { label: string; tone: Tone; icon: 'plus' | 'arrowRight' | 'check' | 'alert' | 'xCircle' }> = {
  create: { label: 'Created', tone: 'success', icon: 'plus' },
  'fast-forward': { label: 'Updated', tone: 'success', icon: 'arrowRight' },
  noop: { label: 'Up to date', tone: 'neutral', icon: 'check' },
  'needs-attention': { label: 'Needs attention', tone: 'danger', icon: 'alert' },
  error: { label: 'Error', tone: 'danger', icon: 'xCircle' },
};

type Step = StepsResponse['items'][number];

/** Live log: fetches only new steps (afterSeq) every 1.5 s until the run is complete. */
function StepLog({ runId }: { runId: number }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stopped = false;
    let lastSeq = 0;
    let timer: ReturnType<typeof setTimeout>;
    setSteps([]);
    const tick = async () => {
      try {
        const r = await api.get<StepsResponse>(`/runs/${runId}/steps?afterSeq=${lastSeq}`);
        if (stopped) return;
        if (r.items.length) setSteps((s) => [...s, ...r.items]);
        lastSeq = r.lastSeq;
        if (!r.complete) timer = setTimeout(() => void tick(), 1500);
      } catch (e) {
        if (!stopped) { setError(errorMessage(e)); timer = setTimeout(() => void tick(), 5000); }
      }
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [runId]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [steps.length]);

  return (
    <div ref={box} tabIndex={0} role="log" aria-label="Run log" className="max-h-[28rem] overflow-y-auto rounded-b-card bg-log-bg px-4 py-3 font-mono text-[12.5px] leading-relaxed text-log-fg focus-visible:outline-offset-[-2px]">
      {error && <p className="text-[#f0a3a3]">{error}</p>}
      {steps.length === 0 && <p className="text-[#8d968f]">No log entries yet.</p>}
      {steps.map((s) => (
        <div key={s.seq} className="flex gap-4 max-sm:gap-2.5">
          <span className="shrink-0 select-none tabular-nums text-[#7f8981]">{new Date(s.at).toLocaleTimeString()}</span>
          <span className={cn('min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]', s.level === 'error' && 'text-[#f0a3a3]', s.level === 'warn' && 'text-[#e8c07d]')}>{s.message}</span>
        </div>
      ))}
    </div>
  );
}

export function RunDetailPage() {
  const ref = useParams().id ?? '';
  const q = useRun(ref);
  const navigate = useNavigate();
  const id = q.data?.id ?? 0;
  // An old numeric link (/runs/7): show the encrypted ref in the address bar instead.
  const dataRef = q.data?.ref;
  useEffect(() => { if (dataRef && dataRef !== ref) navigate(`/runs/${dataRef}`, { replace: true }); }, [dataRef, ref, navigate]);
  const qc = useQueryClient();
  const toast = useToast();
  const cancel = useMutation({
    mutationFn: () => api.post(`/runs/${id}/cancel`),
    onSuccess: () => { void qc.invalidateQueries(); toast.success('Queued run cancelled.'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (q.isPending) return <Card flush><SkeletonRows rows={4} /></Card>;
  if (q.isError) {
    return (
      <>
        <PageHeader title="Run" back={{ to: '/runs', label: 'Backup history' }} />
        <Card><ErrorState title="Could not load the run" error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} /></Card>
      </>
    );
  }
  const r = q.data;

  return (
    <>
      <PageHeader
        back={{ to: '/runs', label: 'Backup history' }}
        title={<><span>Run <span className="font-mono">#{r.id}</span></span><RunStateBadge state={r.state} /></>}
        meta={<>
          <Link to={`/jobs/${r.jobRef}`} className="tap inline-flex items-center gap-1.5 text-sm font-medium text-accent-text hover:underline"><Icon name="repo" className="h-3.5 w-3.5" />{r.jobName}</Link>
          <span className="text-[13px] text-muted">· {TRIGGER_TEXT[r.trigger]} · attempt {r.attempt}</span>
        </>}
        actions={r.state === 'queued' && <Button variant="secondary" loading={cancel.isPending} onClick={() => cancel.mutate()}><Icon name="close" className="h-4 w-4" />Cancel run</Button>}
      />
      <div className="space-y-5">
        {r.error && <Alert kind="error" title={r.error.code}>{r.error.message}</Alert>}
        {r.suggestedAction && <Alert kind="info" title="What to do">{r.suggestedAction}</Alert>}
        {r.nextAttemptRunId && <Alert kind="info">A retry was scheduled: <Link to={`/runs/${r.nextAttemptRunRef}`} className="font-medium underline underline-offset-2">run #{r.nextAttemptRunId}</Link>.</Alert>}

        <Card flush className="overflow-hidden">
          <div className="hairline-grid grid grid-cols-2 lg:grid-cols-4">
            <Metric label="Queued" value={<span className="text-sm font-medium">{dateTime(r.queuedAt)}</span>} />
            <Metric label="Started" value={<span className="text-sm font-medium">{dateTime(r.startedAt)}</span>} />
            <Metric label="Finished" value={<span className="text-sm font-medium">{dateTime(r.finishedAt)}</span>} />
            <Metric label="Duration" value={<span className="text-sm font-medium">{duration(r.durationMs)}</span>} />
          </div>
        </Card>

        <Card flush title="Branches">
          {r.branches.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{r.state === 'queued' || r.state === 'running' ? 'Waiting for results…' : 'No branch results.'}</p> : (
            <>
            <ul className="divide-y divide-line md:hidden" aria-label="Branches">
              {r.branches.map((b) => (
                <li key={b.sourceBranch} className="space-y-1.5 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 break-all font-mono text-[13px] font-medium text-fg">{b.sourceBranch}</span>
                    <Badge className="shrink-0" tone={ACTION[b.action].tone} icon={ACTION[b.action].icon}>{ACTION[b.action].label}</Badge>
                  </div>
                  {b.destinationBranch !== b.sourceBranch && <p className="flex items-center gap-1.5 text-muted"><Icon name="arrowRight" className="h-3 w-3 shrink-0 text-subtle" /><span className="min-w-0 break-all font-mono text-[12.5px]">{b.destinationBranch}</span></p>}
                  <p className="text-[13px] text-muted">
                    {b.commitsAdded != null && <>{b.commitsAdded} new commit{b.commitsAdded === 1 ? '' : 's'} · </>}
                    <span className="font-mono text-[12px]">{shortSha(b.oldDstTip)} → <span className="text-fg">{shortSha(b.newDstTip ?? b.srcTip)}</span></span>
                    {' · '}{b.verified ? <span className="text-success">Verified</span> : 'Not verified'}
                  </p>
                  {b.explanation && <p className="text-[13px] leading-relaxed text-muted">{b.explanation}</p>}
                  {b.error && <p className="text-[13px] text-danger-text">{b.error.message}</p>}
                  {b.warnings.map((w) => <p key={w} className="text-[13px] text-warning">{WARNING_TEXT[w]}</p>)}
                </li>
              ))}
            </ul>
            <Table className="hidden md:block" head={['Branch', 'Result', 'New commits', 'Before → after', 'Verified']}>
              {r.branches.map((b) => (
                <tr key={b.sourceBranch} className="align-top">
                  <Td className="max-w-xl">
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono text-[12.5px]">
                      <span className="text-fg">{b.sourceBranch}</span><Icon name="arrowRight" className="h-3 w-3 text-subtle" /><span className="text-muted">{b.destinationBranch}</span>
                    </span>
                    {b.explanation && <p className="mt-1 text-xs leading-relaxed text-muted">{b.explanation}</p>}
                    {b.error && <p className="mt-1 text-xs text-danger-text">{b.error.message}</p>}
                    {b.warnings.map((w) => <p key={w} className="mt-1 text-xs text-warning">{WARNING_TEXT[w]}</p>)}
                  </Td>
                  <Td><Badge tone={ACTION[b.action].tone} icon={ACTION[b.action].icon}>{ACTION[b.action].label}</Badge></Td>
                  <Td className="tabular-nums">{b.commitsAdded ?? '—'}</Td>
                  <Td className="whitespace-nowrap font-mono text-[12px] text-muted">{shortSha(b.oldDstTip)} → <span className="text-fg">{shortSha(b.newDstTip ?? b.srcTip)}</span></Td>
                  <Td>{b.verified ? <Badge tone="success" icon="checkCircle">Verified</Badge> : <Badge icon="minusCircle">No</Badge>}</Td>
                </tr>
              ))}
            </Table>
            </>
          )}
        </Card>

        <Card flush title="Log"><StepLog runId={r.id} key={r.state === 'queued' ? 'q' : 'r'} /></Card>
        {r.previousRunId && <p className="text-sm text-muted">Previous attempt: <Link to={`/runs/${r.previousRunRef}`} className="font-medium text-accent-text underline underline-offset-2">run #{r.previousRunId}</Link></p>}
      </div>
    </>
  );
}

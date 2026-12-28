import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../components/icons';
import { useToast } from '../components/toast';
import { Alert, Button, Card, ErrorState, Field, Input, Loading, PageHeader } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { keys, useSettings } from '../lib/queries';

type Form = { runRetentionDays: number; stepRetentionDays: number; credentialExpiryWarningDays: number };
const LIMITS: Record<keyof Form, [number, number]> = { runRetentionDays: [30, 3650], stepRetentionDays: [7, 365], credentialExpiryWarningDays: [1, 90] };

function RetentionCard() {
  const q = useSettings();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const initial: Form | null = q.data ? { runRetentionDays: q.data.runRetentionDays, stepRetentionDays: q.data.stepRetentionDays, credentialExpiryWarningDays: q.data.credentialExpiryWarningDays } : null;
  useEffect(() => { if (q.data) setForm({ runRetentionDays: q.data.runRetentionDays, stepRetentionDays: q.data.stepRetentionDays, credentialExpiryWarningDays: q.data.credentialExpiryWarningDays }); }, [q.data]);
  const save = useMutation({
    mutationFn: () => api.patch('/settings', { ...form, expectedUpdatedAt: q.data!.updatedAt }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: keys.settings }); toast.success('Backup policy saved.'); },
  });

  if (q.isPending || !form || !initial) return <Card title="Retention"><Loading /></Card>;
  if (q.isError) return <Card title="Retention"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Card>;

  const errors = Object.fromEntries((Object.keys(LIMITS) as (keyof Form)[]).map((k) => {
    const [min, max] = LIMITS[k];
    const v = form[k];
    return [k, !Number.isInteger(v) || v < min || v > max ? `Enter a whole number from ${min} to ${max}.` : undefined];
  })) as Record<keyof Form, string | undefined>;
  const invalid = Object.values(errors).some(Boolean);
  const dirty = (Object.keys(form) as (keyof Form)[]).some((k) => form[k] !== initial[k]);

  const num = (k: keyof Form, label: string, hint: string) => (
    <Field label={label} htmlFor={k} hint={hint} error={errors[k]}>
      <Input id={k} type="number" inputMode="numeric" min={LIMITS[k][0]} max={LIMITS[k][1]} value={Number.isNaN(form[k]) ? '' : form[k]}
        onChange={(e) => setForm({ ...form, [k]: e.target.value === '' ? Number.NaN : Number(e.target.value) })} />
    </Field>
  );

  return (
    <Card title="Retention and warnings" description="How long GitVault keeps its own records. Your Git backups are never deleted."
      footer={<>
        {dirty && <span className="mr-auto text-[13px] text-muted">Unsaved changes</span>}
        <Button variant="ghost" disabled={!dirty || save.isPending} onClick={() => { setForm(initial); save.reset(); }}>Reset</Button>
        <Button type="submit" form="retention-form" disabled={!dirty || invalid} loading={save.isPending}>Save policy</Button>
      </>}>
      <form id="retention-form" className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); if (dirty && !invalid && !save.isPending) save.mutate(); }}>
        {save.isError && <Alert kind="error">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-5 md:grid-cols-3">
          {num('runRetentionDays', 'Keep run history (days)', '30–3650. The latest successful run of each job is always kept.')}
          {num('stepRetentionDays', 'Keep detailed run logs (days)', '7–365. Step-by-step logs shown on a run’s page.')}
          {num('credentialExpiryWarningDays', 'Warn before a token expires (days)', '1–90. Shown as a banner on the overview.')}
        </div>
      </form>
    </Card>
  );
}

const RULES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'arrowRight', title: 'Fast-forward only', text: 'A branch is updated only when the new commits extend the backup. If the source was force-pushed or the backup was changed, the job stops with “Needs attention” and the backup is left as it was.' },
  { icon: 'shield', title: 'Never overwrites or deletes', text: 'GitVault never force-pushes and never deletes a branch at the destination, even when it disappears from the source.' },
  { icon: 'branch', title: 'Shared destinations stay separate', text: 'When you are only a collaborator on the destination, backups go to gitvault/<branch> and other branches are not touched.' },
  { icon: 'checkCircle', title: 'Every push is verified', text: 'After each push GitVault reads the destination back and confirms the branch points at the expected commit.' },
  { icon: 'refresh', title: 'Automatic retries', text: 'Network errors, GitHub outages, rate limits and timeouts are retried up to 3 times, after 1, 5 and 15 minutes.' },
  { icon: 'clock', title: 'Missed runs catch up', text: 'If GitVault was off when a backup was due, it runs once when GitVault starts again.' },
];

export function PoliciesPage() {
  return (
    <>
      <PageHeader title="Backup policies" description="Retention settings you can change, and the safety rules every backup follows." />
      <div className="space-y-5">
        <RetentionCard />
        <Card title="Safety rules" description="Built into the sync engine for every job. They can’t be turned off.">
          <ul className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            {RULES.map((r) => (
              <li key={r.title} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text"><Icon name={r.icon} className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-fg">{r.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{r.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

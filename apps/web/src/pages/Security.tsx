import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { changePasswordRequest, type ChangePasswordRequest } from '@gitvault/contracts';
import { Icon, type IconName } from '../components/icons';
import { useToast } from '../components/toast';
import { Alert, Button, Card, Field, Input, Modal, PageHeader } from '../components/ui';
import { api, applyFieldErrors, downloadPost, errorMessage } from '../lib/api';

function PasswordCard() {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const form = useForm<ChangePasswordRequest>({ resolver: zodResolver(changePasswordRequest), defaultValues: { currentPassword: '', newPassword: '' } });
  const submit = form.handleSubmit(async (v) => {
    setError(null); setConfirmError(null);
    if (v.newPassword !== confirm) { setConfirmError('The passwords do not match.'); return; }
    try {
      await api.post('/auth/password', v);
      form.reset(); setConfirm('');
      toast.success('Password changed. Other sessions were signed out.');
    } catch (e) {
      if (!applyFieldErrors(e, form.setError as never)) setError(errorMessage(e));
    }
  });
  return (
    <Card title="Password" description="Changing it signs out every other browser session."
      footer={<Button type="submit" form="password-form" loading={form.formState.isSubmitting}>Change password</Button>}>
      <form id="password-form" onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        <Field label="Current password" htmlFor="cur" error={form.formState.errors.currentPassword?.message}>
          <Input id="cur" type="password" autoComplete="current-password" {...form.register('currentPassword')} />
        </Field>
        <Field label="New password" htmlFor="new" error={form.formState.errors.newPassword?.message} hint="At least 12 characters. A passphrase of a few words works well.">
          <Input id="new" type="password" autoComplete="new-password" {...form.register('newPassword')} />
        </Field>
        <Field label="Confirm new password" htmlFor="new2" error={confirmError ?? undefined}>
          <Input id="new2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => { setConfirm(e.target.value); setConfirmError(null); }} />
        </Field>
      </form>
    </Card>
  );
}

function BackupCard() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setPassword(''); setError(null); };
  const download = async () => {
    if (!password || busy) return;
    setError(null); setBusy(true);
    try {
      await downloadPost('/system/backup', { password }, 'gitvault-backup.sql');
      close();
      toast.success('Database export downloaded. Keep it with a copy of the master key.');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card title="Export GitVault’s database" description="A .sql file of GitVault’s own data: jobs, run history and encrypted tokens."
      footer={<Button variant="secondary" onClick={() => setOpen(true)}><Icon name="download" className="h-4 w-4" />Download export…</Button>}>
      <div className="space-y-2 text-[13px] leading-relaxed text-muted">
        <p>Your Git backups live in their own repositories and are not part of this file.</p>
        <p>To restore: start GitVault once on an empty database so it creates the tables, stop it, then import the file in phpMyAdmin (Import tab). You also need the <b className="text-fg">master key file</b>: keep a copy somewhere safe, separate from the export.</p>
      </div>
      <Modal open={open} onClose={close} title="Confirm your password" description="Required before the export is downloaded." size="sm" busy={busy}
        footer={<><Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button type="submit" form="export-form" loading={busy} disabled={!password}>Download</Button></>}>
        <form id="export-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); void download(); }}>
          {error && <Alert kind="error">{error}</Alert>}
          <Field label="Password" htmlFor="bpw"><Input id="bpw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></Field>
        </form>
      </Modal>
    </Card>
  );
}

const FACTS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'lock', title: 'Tokens encrypted at rest', text: 'AES-256-GCM with a master key stored in a separate file, never in the database.' },
  { icon: 'key', title: 'Password hashed with Argon2id', text: 'GitVault never stores your password itself.' },
  { icon: 'clock', title: 'Sessions expire', text: 'After 12 hours without activity, and after 7 days at most.' },
  { icon: 'shield', title: 'Sign-in protection', text: '5 failed attempts lock sign-in for 15 minutes. Every sign-in is recorded in the audit log.' },
];

export function SecurityPage() {
  return (
    <>
      <PageHeader title="Security" description="Your password, a database export, and how GitVault protects your data." />
      <div className="grid gap-5 lg:grid-cols-2">
        <PasswordCard />
        <div className="space-y-5">
          <BackupCard />
          <Card title="How your data is protected">
            <ul className="space-y-4">
              {FACTS.map((f) => (
                <li key={f.title} className="flex gap-3">
                  <Icon name={f.icon} className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
                  <div><p className="text-sm font-semibold text-fg">{f.title}</p><p className="text-[13px] text-muted">{f.text}</p></div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

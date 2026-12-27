import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';
import { loginRequest, setupRequest, type LoginRequest, type SetupRequest } from '@gitvault/contracts';
import { Icon } from '../components/icons';
import { Alert, Button, Field, Input } from '../components/ui';
import { api, ApiError, applyFieldErrors, errorMessage } from '../lib/api';
import { keys } from '../lib/queries';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="glass-strong relative overflow-hidden rounded-3xl px-6 py-8 sm:px-8">
          {/* light reflection across the top of the glass */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-white/50 to-transparent dark:from-white/5" aria-hidden />
          <div className="relative mb-7 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-violet-500 shadow-xl shadow-brand-600/30 ring-1 ring-white/50">
              <Icon name="vault" className="h-7 w-7 text-white" />
            </span>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
          </div>
          <div className="relative">{children}</div>
        </div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <Icon name="shield" className="h-3.5 w-3.5" /> Self-hosted. Your tokens stay encrypted on this computer.
        </p>
      </div>
    </div>
  );
}

export function SetupPage() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<SetupRequest>({ resolver: zodResolver(setupRequest), defaultValues: { username: '', password: '' } });
  const [confirm, setConfirm] = useState('');

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    if (values.password !== confirm) { form.setError('password', { message: 'Passwords do not match.' }); return; }
    try {
      await api.post('/auth/setup', values);
      await qc.invalidateQueries({ queryKey: keys.auth });
    } catch (e) {
      if (!applyFieldErrors(e, form.setError as never)) setError(errorMessage(e));
    }
  });

  return (
    <AuthShell title="Welcome to GitVault" subtitle="Create the owner account. You are the only user.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        <Field label="Username" htmlFor="username" error={form.formState.errors.username?.message}>
          <Input id="username" autoComplete="username" autoFocus {...form.register('username')} aria-invalid={!!form.formState.errors.username} />
        </Field>
        <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message} hint="At least 12 characters. A passphrase works well.">
          <Input id="password" type="password" autoComplete="new-password" {...form.register('password')} aria-invalid={!!form.formState.errors.password} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>Create account</Button>
      </form>
    </AuthShell>
  );
}

export function LoginPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: string; expired?: boolean } | null;
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginRequest>({ resolver: zodResolver(loginRequest), defaultValues: { username: '', password: '' } });

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.post('/auth/login', values, { quiet401: true });
      await qc.invalidateQueries({ queryKey: keys.auth });
      navigate(state?.from && state.from !== '/login' ? state.from : '/', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        const secs = Number(e.details?.retryAfter ? (new Date(String(e.details.retryAfter)).getTime() - Date.now()) / 1000 : 900);
        setError(`Too many failed attempts. Try again in about ${Math.max(1, Math.ceil(secs / 60))} minutes.`);
      } else {
        setError(errorMessage(e));
      }
    }
  });

  return (
    <AuthShell title="Sign in to GitVault" subtitle="Your personal Git backup vault">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {state?.expired && !error && <Alert kind="info">Your session expired. Please sign in again.</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
        <Field label="Username" htmlFor="username" error={form.formState.errors.username?.message}>
          <Input id="username" autoComplete="username" autoFocus {...form.register('username')} />
        </Field>
        <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message}>
          <Input id="password" type="password" autoComplete="current-password" {...form.register('password')} />
        </Field>
        <Button type="submit" className="w-full" loading={form.formState.isSubmitting}>Sign in</Button>
      </form>
    </AuthShell>
  );
}

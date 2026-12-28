import { useState, type ReactNode } from 'react';
import type { GitCheckResponse, LocalInspectResponse } from '@gitvault/contracts';
import { api, errorMessage } from '../lib/api';
import { Alert, Badge, Button, Check, ChoiceCard, Field, Input, Select } from './ui';

export interface LocalSourceState {
  path: string;
  info: LocalInspectResponse | null;
  refMode: 'remote' | 'local';
  remote: string;
  fetchFirst: boolean;
  watchChanges: boolean;
}
export const emptyLocalSource: LocalSourceState = { path: '', info: null, refMode: 'remote', remote: 'origin', fetchFirst: true, watchChanges: true };

/** Branch names a local source offers for the chosen mode and remote. */
export function localBranches(s: LocalSourceState): { name: string; isDefault: boolean }[] {
  if (!s.info) return [];
  const list = s.refMode === 'remote'
    ? s.info.remoteBranches.filter((b) => b.remote === s.remote).map((b) => b.name)
    : s.info.localBranches.map((b) => b.name);
  return list.sort().map((name) => ({ name, isDefault: name === s.info!.currentBranch }));
}

function Choice({ checked, onChange, title, children }: { checked: boolean; onChange: () => void; title: string; children: ReactNode }) {
  return <ChoiceCard name="ref-mode" checked={checked} onChange={onChange} title={title}>{children}</ChoiceCard>;
}

/** A git clone on this computer. GitVault reads it with your own git login; no token needed. */
export function LocalSourcePicker({ value, onChange }: { value: LocalSourceState; onChange: (s: LocalSourceState) => void }) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setError(null);
    setChecking(true);
    try {
      const info = await api.post<LocalInspectResponse>('/local/inspect', { path: value.path });
      const remote = info.remotes.some((r) => r.name === value.remote) ? value.remote : (info.remotes[0]?.name ?? 'origin');
      onChange({ ...value, path: info.path, info, remote, refMode: info.remotes.length === 0 ? 'local' : value.refMode });
    } catch (e) {
      onChange({ ...value, info: null });
      setError(errorMessage(e));
    } finally {
      setChecking(false);
    }
  };
  const info = value.info;

  return (
    <div className="space-y-4">
      <Field label="Folder of the cloned repository" htmlFor="local-path" hint="The full path, e.g. /home/you/projects/app. GitVault uses your own git login (SSH key or saved credentials) for it.">
        <div className="flex gap-2">
          <Input id="local-path" className="font-mono" placeholder="/home/you/projects/app" value={value.path}
            onChange={(e) => onChange({ ...value, path: e.target.value, info: null })}
            onKeyDown={(e) => { if (e.key === 'Enter' && value.path.trim()) void check(); }} />
          <Button variant="secondary" loading={checking} disabled={!value.path.trim()} onClick={() => void check()}>Check</Button>
        </div>
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
      {info && (
        <>
          <Alert kind="info">
            Found <b className="font-mono">{info.path}</b>{info.bare && <> (bare)</>}
            {info.currentBranch && <> · on <code>{info.currentBranch}</code></>}
            {' · '}{info.localBranches.length} local branch(es), {info.remotes.length} remote(s)
          </Alert>
          <div className="space-y-2">
            <p className="text-sm font-medium">What should be backed up?</p>
            <Choice checked={value.refMode === 'remote'} onChange={() => onChange({ ...value, refMode: 'remote' })} title="The server's branches (recommended)">
              Your clone's copy of the remote, such as <code>origin/main</code>. It holds everyone's pushed commits and isn't affected by your unpushed work.
            </Choice>
            <Choice checked={value.refMode === 'local'} onChange={() => onChange({ ...value, refMode: 'local', fetchFirst: false })} title="My local branches">
              Branches in this folder, such as <code>main</code>, including commits you haven't pushed yet. A rebase or reset of a branch makes it "Needs attention".
            </Choice>
          </div>
          {value.refMode === 'remote' && (
            info.remotes.length === 0
              ? <Alert kind="warn">This folder has no remotes. Choose "My local branches".</Alert>
              : (
                <div className="space-y-3">
                  <Field label="Remote" htmlFor="local-remote">
                    <Select id="local-remote" value={value.remote} onChange={(e) => onChange({ ...value, remote: e.target.value })}>
                      {info.remotes.map((r) => <option key={r.name} value={r.name}>{r.name} — {r.url}</option>)}
                    </Select>
                  </Field>
                  <Check checked={value.fetchFirst} onChange={(c) => onChange({ ...value, fetchFirst: c })}
                    label={<>Run <code className="text-[12.5px]">git fetch {value.remote}</code> before each scheduled backup</>}
                    description={<>So teammates' new commits are included. It only updates <code className="text-[12px]">{value.remote}/*</code>; your branches and files are not touched.</>} />
                </div>
              )
          )}
          <Check checked={value.watchChanges} onChange={(c) => onChange({ ...value, watchChanges: c })}
            label="Back up automatically when a selected branch gets new commits"
            description="Within about a minute of a commit, pull or fetch. The schedule still runs as a safety net." />
        </>
      )}
    </div>
  );
}

export interface GitDestinationState { url: string; checked: GitCheckResponse | null; ownership: 'owned' | 'shared' }
export const emptyGitDestination: GitDestinationState = { url: '', checked: null, ownership: 'owned' };

/** Any git URL (SSH or HTTPS) your own git login can push to. */
export function GitDestinationPicker({ value, onChange }: { value: GitDestinationState; onChange: (s: GitDestinationState) => void }) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = async () => {
    setError(null);
    setChecking(true);
    try {
      const checked = await api.post<GitCheckResponse>('/git/check', { url: value.url });
      onChange({ ...value, url: checked.url, checked });
    } catch (e) {
      onChange({ ...value, checked: null });
      setError(errorMessage(e));
    } finally {
      setChecking(false);
    }
  };
  return (
    <div className="space-y-4">
      <Field label="Backup repository URL" htmlFor="git-url" hint="SSH (git@github.com:you/backup.git) or HTTPS. Create an empty private repository first. Never put a password or token in the URL.">
        <div className="flex gap-2">
          <Input id="git-url" className="font-mono" placeholder="git@github.com:you/app-backup.git" value={value.url}
            onChange={(e) => onChange({ ...value, url: e.target.value, checked: null })}
            onKeyDown={(e) => { if (e.key === 'Enter' && value.url.trim()) void check(); }} />
          <Button variant="secondary" loading={checking} disabled={!value.url.trim()} onClick={() => void check()}>Check</Button>
        </div>
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
      {value.checked && (
        <>
          <Alert kind="info">Your git login can reach <b className="font-mono">{value.checked.name}</b> · {value.checked.branches.length === 0 ? 'empty repository' : `${value.checked.branches.length} branch(es)`}.</Alert>
          <div className="space-y-2">
            <p className="text-sm font-medium">Is this repository yours?</p>
            <div className="flex flex-wrap gap-x-4 gap-y-3 text-sm touch:gap-y-0">
              <Check type="radio" name="dest-ownership" checked={value.ownership === 'owned'} onChange={() => onChange({ ...value, ownership: 'owned' })} label={<>Yes, it's mine <Badge tone="success">owned</Badge></>} />
              <Check type="radio" name="dest-ownership" checked={value.ownership === 'shared'} onChange={() => onChange({ ...value, ownership: 'shared' })} label={<>No, I'm a collaborator <Badge tone="info">shared</Badge></>} />
            </div>
          </div>
          <Alert kind="warn">GitVault can't check whether this repository is private. Make sure it is before backing up company or client code.</Alert>
        </>
      )}
    </div>
  );
}

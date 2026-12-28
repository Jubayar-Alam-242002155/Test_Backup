import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { keys } from '../lib/queries';
import { Icon } from './icons';
import { useToast } from './toast';
import { Alert, Button, Field, Input, Modal } from './ui';

/**
 * Permanent delete of a job: its settings, branch mappings and run history.
 * The backup repository is never touched: every branch already backed up stays where it is.
 * The owner types the job name to confirm, because this cannot be undone.
 */
export function DeleteJobModal({ job, onClose, onDeleted }: { job: { id: number; ref: string; name: string; destination: { fullName: string } }; onClose: () => void; onDeleted?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const del = useMutation({
    mutationFn: () => api.delete(`/jobs/${job.id}`),
    onSuccess: () => {
      // Leave the job's page first, so nothing refetches the deleted job (a 404).
      onClose();
      onDeleted?.();
      qc.removeQueries({ queryKey: keys.job(job.ref) });
      qc.removeQueries({ queryKey: keys.job(job.id) });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'job' });
      toast.success(<><b>{job.name}</b> was deleted. Its backup repository was not changed.</>);
    },
  });
  const matches = typed.trim() === job.name;
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      dismissible={false}
      busy={del.isPending}
      title="Delete backup job"
      description="This permanently removes the job, its schedule and its run history."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={del.isPending}>Cancel</Button>
          <Button variant="danger" type="submit" form="delete-job-form" disabled={!matches} loading={del.isPending}>
            {!del.isPending && <Icon name="trash" />}Delete job
          </Button>
        </>
      }
    >
      <form id="delete-job-form" className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); if (matches && !del.isPending) del.mutate(); }}>
        {del.isError && <Alert kind="error">{errorMessage(del.error)}</Alert>}
        <Alert kind="success" title="Your backup stays safe">
          Nothing is deleted from <span className="break-all font-mono">{job.destination.fullName}</span>. Every branch already backed up stays there.
        </Alert>
        <Field label={<>Type <span className="rounded bg-sunken px-1 font-mono text-[12.5px]">{job.name}</span> to confirm</>} htmlFor="confirm-delete">
          <Input id="confirm-delete" autoFocus autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

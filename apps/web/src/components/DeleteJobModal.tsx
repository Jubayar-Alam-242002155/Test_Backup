import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { keys } from '../lib/queries';
import { Icon } from './icons';
import { Alert, Button, Field, Input, Modal } from './ui';

/**
 * Permanent delete of a job: its settings, branch mappings and run history.
 * The backup repository is never touched: every branch already backed up stays where it is.
 * The owner types the job name to confirm, because this cannot be undone.
 */
export function DeleteJobModal({ job, onClose, onDeleted }: { job: { id: number; name: string; destination: { fullName: string } }; onClose: () => void; onDeleted?: () => void }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const del = useMutation({
    mutationFn: () => api.delete(`/jobs/${job.id}`),
    onSuccess: () => {
      // Leave the job's page first, so nothing refetches the deleted job (a 404).
      onClose();
      onDeleted?.();
      qc.removeQueries({ queryKey: keys.job(job.id) });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'job' });
    },
  });
  const matches = typed.trim() === job.name;
  return (
    <Modal
      open
      onClose={onClose}
      title="Delete backup job"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={!matches} loading={del.isPending} onClick={() => del.mutate()}>
            <Icon name="trash" /> Delete job
          </Button>
        </>
      }
    >
      <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); if (matches) del.mutate(); }}>
        {del.isError && <Alert kind="error">{errorMessage(del.error)}</Alert>}
        <p>
          This permanently deletes <strong>{job.name}</strong>, its schedule and its run history. It can't be undone.
        </p>
        <Alert kind="success" title="Your backup is safe">
          Nothing is deleted from <span className="font-mono">{job.destination.fullName}</span>. Every branch already backed up stays there.
        </Alert>
        <Field label={`Type the job name to confirm: ${job.name}`} htmlFor="confirm-delete">
          <Input id="confirm-delete" autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

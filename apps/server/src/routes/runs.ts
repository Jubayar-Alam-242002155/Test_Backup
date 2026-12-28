import { Router } from 'express';
import { runsQuery, stepsQuery } from '@gitvault/contracts';
import { GitVaultError, type Container } from '@gitvault/core';
import { idParam, parse } from '../http';

export function runRoutes(c: Container): Router {
  const r = Router();

  r.get('/runs', async (req, res) => {
    const q = parse(runsQuery, req.query);
    res.json(await c.queries.listRuns({
      limit: q.limit,
      ...(q.jobId ? { jobId: q.jobId } : {}),
      ...(q.state ? { states: q.state } : {}),
      ...(q.before ? { before: q.before } : {}),
      ...(q.search ? { search: q.search } : {}),
    }));
  });

  r.get('/runs/:id', async (req, res) => {
    res.json(await c.queries.runDetail(idParam(c.ids, 'run', req.params.id)));
  });

  r.get('/runs/:id/steps', async (req, res) => {
    const { afterSeq } = parse(stepsQuery, req.query);
    res.json(await c.queries.runSteps(idParam(c.ids, 'run', req.params.id), afterSeq));
  });

  r.post('/runs/:id/cancel', async (req, res) => {
    const id = idParam(c.ids, 'run', req.params.id);
    await c.queries.runDetail(id); // 404 if unknown
    if (!await c.stores.runs.cancelIfQueued(id, c.deps.clock.now())) {
      throw new GitVaultError('CONFLICT', "Only queued backups can be cancelled; a running backup will finish or time out safely.");
    }
    res.json(await c.queries.runDetail(id));
  });

  return r;
}

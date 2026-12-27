import { Router } from 'express';
import { backupRequest, PageQuery, updateSettingsRequest } from '@gitvault/contracts';
import { exportData, GitVaultError, type Container } from '@gitvault/core';
import { clientIp, parse, toDate } from '../http';

export function systemRoutes(c: Container): Router {
  const r = Router();

  r.get('/dashboard', async (_req, res) => {
    res.json(await c.queries.dashboard());
  });

  r.get('/settings', async (_req, res) => {
    res.json(await c.settings.get());
  });

  r.patch('/settings', async (req, res) => {
    const { expectedUpdatedAt, ...patch } = parse(updateSettingsRequest, req.body);
    res.json(await c.settings.update(patch, toDate(expectedUpdatedAt), clientIp(req)));
  });

  r.get('/audit', async (req, res) => {
    const q = parse(PageQuery, req.query);
    const rows = await c.stores.system.listAudit(q.limit, q.before);
    res.json({
      items: rows.map((a) => ({ id: a.id, at: a.at, action: a.action, targetType: a.targetType, targetId: a.targetId, ip: a.ip, details: a.detailsJson ? JSON.parse(a.detailsJson) : null })),
      nextBefore: rows.length === q.limit ? rows[rows.length - 1]!.id : null,
    });
  });

  // Contains encrypted tokens and all configuration: re-check the password even with a valid session.
  r.post('/system/backup', async (req, res) => {
    const { password } = parse(backupRequest, req.body);
    if (!(await c.auth.verifyPassword(password, clientIp(req)))) {
      // Not 401: that would log the user out (API contract §11).
      throw GitVaultError.validation('Password is incorrect.', [{ path: 'password', message: 'Password is incorrect.' }]);
    }
    const now = c.deps.clock.now();
    const dump = await exportData(c.deps.db);
    await c.stores.system.audit({ at: now, action: 'system.backup_download', ip: clientIp(req) });
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gitvault-backup-${now.toISOString().slice(0, 10)}.sql"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(dump);
  });

  return r;
}

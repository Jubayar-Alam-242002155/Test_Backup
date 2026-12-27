import { desc, eq, lt } from 'drizzle-orm';
import { affectedRows, type Db } from '../connection';
import { auditLog, settings, workerHeartbeats } from '../schema';
import { redactObject } from '../../../logging/redact';

export type AuditRow = typeof auditLog.$inferSelect;

export class SystemStore {
  constructor(private readonly db: Db) {}

  // ---------- settings (owner preferences) ----------
  async getSetting<T>(key: string): Promise<{ value: T; updatedAt: Date } | undefined> {
    const [row] = await this.db.q.select().from(settings).where(eq(settings.key, key)).limit(1);
    return row ? { value: JSON.parse(row.valueJson) as T, updatedAt: row.updatedAt } : undefined;
  }

  async setSetting(key: string, value: unknown, now: Date): Promise<void> {
    const valueJson = JSON.stringify(value);
    await this.db.q.insert(settings).values({ key, valueJson, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { valueJson, updatedAt: now } });
  }

  // ---------- audit log (append-only) ----------
  async audit(entry: { at: Date; action: string; targetType?: string; targetId?: number; ip?: string | null; details?: Record<string, unknown> }): Promise<void> {
    await this.db.q.insert(auditLog).values({
      at: entry.at,
      action: entry.action.slice(0, 64),
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      ip: entry.ip?.slice(0, 64) ?? null,
      detailsJson: entry.details ? JSON.stringify(redactObject(entry.details)) : null,
    });
  }

  async listAudit(limit: number, before?: number): Promise<AuditRow[]> {
    const q = this.db.q.select().from(auditLog);
    return (before ? q.where(lt(auditLog.id, before)) : q).orderBy(desc(auditLog.id)).limit(limit);
  }

  async deleteAuditBefore(cutoff: Date): Promise<number> {
    return affectedRows(await this.db.q.delete(auditLog).where(lt(auditLog.at, cutoff)));
  }

  // ---------- worker heartbeat ----------
  async beat(workerId: string, startedAt: Date, now: Date, version: string): Promise<void> {
    await this.db.q.insert(workerHeartbeats).values({ workerId, startedAt, lastBeatAt: now, version })
      .onDuplicateKeyUpdate({ set: { lastBeatAt: now, version } });
  }

  async lastHeartbeat(): Promise<{ workerId: string; lastBeatAt: Date; version: string } | undefined> {
    const [row] = await this.db.q.select().from(workerHeartbeats).orderBy(desc(workerHeartbeats.lastBeatAt)).limit(1);
    return row;
  }

  async pruneHeartbeats(before: Date): Promise<void> {
    await this.db.q.delete(workerHeartbeats).where(lt(workerHeartbeats.lastBeatAt, before));
  }
}

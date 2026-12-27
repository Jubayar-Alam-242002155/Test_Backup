import { and, eq, gt, lt, ne, or, sql } from 'drizzle-orm';
import { affectedRows, insertId, type Db } from '../connection';
import { loginAttempts, owner, sessions } from '../schema';

export type OwnerRow = typeof owner.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;

export class AuthStore {
  constructor(private readonly db: Db) {}

  async getOwner(): Promise<OwnerRow | undefined> {
    const [row] = await this.db.q.select().from(owner).where(eq(owner.id, 1)).limit(1);
    return row;
  }

  async createOwner(username: string, passwordHash: string, now: Date): Promise<void> {
    await this.db.q.insert(owner).values({ id: 1, username, passwordHash, passwordChangedAt: now, createdAt: now, updatedAt: now });
  }

  async updatePassword(passwordHash: string, now: Date): Promise<void> {
    await this.db.q.update(owner).set({ passwordHash, passwordChangedAt: now, updatedAt: now }).where(eq(owner.id, 1));
  }

  async createSession(s: Omit<typeof sessions.$inferInsert, 'id'>): Promise<SessionRow> {
    const id = insertId(await this.db.q.insert(sessions).values(s));
    const [row] = await this.db.q.select().from(sessions).where(eq(sessions.id, id));
    return row!;
  }

  async findSession(tokenHash: string): Promise<SessionRow | undefined> {
    const [row] = await this.db.q.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
    return row;
  }

  async touchSession(id: number, now: Date, idleExpiresAt: Date): Promise<void> {
    await this.db.q.update(sessions).set({ lastSeenAt: now, idleExpiresAt }).where(eq(sessions.id, id));
  }

  async deleteSession(id: number): Promise<void> {
    await this.db.q.delete(sessions).where(eq(sessions.id, id));
  }

  async deleteSessionsExcept(keepId: number | null): Promise<void> {
    if (keepId === null) await this.db.q.delete(sessions);
    else await this.db.q.delete(sessions).where(ne(sessions.id, keepId));
  }

  async deleteExpiredSessions(now: Date): Promise<number> {
    return affectedRows(await this.db.q.delete(sessions).where(or(lt(sessions.absoluteExpiresAt, now), lt(sessions.idleExpiresAt, now))));
  }

  async recordLoginAttempt(ip: string, username: string | null, success: boolean, at: Date): Promise<void> {
    await this.db.q.insert(loginAttempts).values({ ip: ip.slice(0, 64), username: username?.slice(0, 64) ?? null, success, attemptedAt: at });
  }

  async recentFailures(ip: string, since: Date): Promise<{ count: number; oldest: Date | null }> {
    const [row] = await this.db.q
      .select({ count: sql<number>`count(*)`.mapWith(Number), oldest: sql`min(${loginAttempts.attemptedAt})`.mapWith(loginAttempts.attemptedAt) })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false), gt(loginAttempts.attemptedAt, since)));
    return { count: row?.count ?? 0, oldest: row?.oldest ?? null };
  }

  async clearFailures(ip: string): Promise<void> {
    await this.db.q.delete(loginAttempts).where(and(eq(loginAttempts.ip, ip), eq(loginAttempts.success, false)));
  }

  async deleteLoginAttemptsBefore(cutoff: Date): Promise<number> {
    return affectedRows(await this.db.q.delete(loginAttempts).where(lt(loginAttempts.attemptedAt, cutoff)));
  }
}

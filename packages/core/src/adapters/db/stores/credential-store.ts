import { eq, or, sql } from 'drizzle-orm';
import { insertId, type Db } from '../connection';
import { credentials, jobs } from '../schema';

export type CredentialRow = typeof credentials.$inferSelect;
export type CredentialInsert = Omit<typeof credentials.$inferInsert, 'id'>;

export class CredentialStore {
  constructor(private readonly db: Db) {}

  async insert(values: CredentialInsert): Promise<CredentialRow> {
    const id = insertId(await this.db.q.insert(credentials).values(values));
    return (await this.get(id))!;
  }

  async get(id: number): Promise<CredentialRow | undefined> {
    const [row] = await this.db.q.select().from(credentials).where(eq(credentials.id, id)).limit(1);
    return row;
  }

  async getByLabel(label: string): Promise<CredentialRow | undefined> {
    const [row] = await this.db.q.select().from(credentials).where(eq(credentials.label, label)).limit(1);
    return row;
  }

  async list(): Promise<(CredentialRow & { usedByJobs: number })[]> {
    const rows = await this.db.q
      .select({
        c: credentials,
        usedByJobs: sql<number>`(SELECT count(*) FROM ${jobs} j WHERE j.archived_at IS NULL AND (j.source_credential_id = ${credentials.id} OR j.destination_credential_id = ${credentials.id}))`.mapWith(Number),
      })
      .from(credentials)
      .orderBy(credentials.label);
    return rows.map((r) => ({ ...r.c, usedByJobs: r.usedByJobs }));
  }

  async update(id: number, values: Partial<CredentialInsert>): Promise<CredentialRow> {
    await this.db.q.update(credentials).set(values).where(eq(credentials.id, id));
    const row = await this.get(id);
    if (!row) throw new Error(`credential ${id} not found`);
    return row;
  }

  async delete(id: number): Promise<void> {
    await this.db.q.delete(credentials).where(eq(credentials.id, id));
  }

  /** All jobs (active and archived) referencing the credential. */
  async jobsUsing(id: number): Promise<{ id: number; name: string; archived: boolean; enabled: boolean }[]> {
    const rows = await this.db.q
      .select({ id: jobs.id, name: jobs.name, archivedAt: jobs.archivedAt, enabled: jobs.enabled })
      .from(jobs)
      .where(or(eq(jobs.sourceCredentialId, id), eq(jobs.destinationCredentialId, id)))
      .orderBy(jobs.name);
    return rows.map((r) => ({ id: r.id, name: r.name, archived: r.archivedAt !== null, enabled: r.enabled }));
  }
}

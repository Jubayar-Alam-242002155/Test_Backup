import { and, asc, eq, inArray, isNull, lte, ne } from 'drizzle-orm';
import type { SyncEdge } from '../../../domain/loop-detection';
import type { Ownership, Schedule } from '../../../domain/types';
import { insertId, type Db } from '../connection';
import { branchMappings, jobs } from '../schema';

type JobRow = typeof jobs.$inferSelect;

export interface JobRecord {
  id: number;
  name: string;
  sourceRepositoryId: number;
  /** null: the owner's own git login is used (local sources, git-URL destinations). */
  sourceCredentialId: number | null;
  destinationRepositoryId: number;
  destinationCredentialId: number | null;
  destinationOwnership: Ownership;
  sourceRefPrefix: string;
  sourceFetchFirst: boolean;
  watchChanges: boolean;
  allowPublicDestination: boolean;
  schedule: Schedule;
  scheduleAnchorAt: Date;
  nextRunAt: Date;
  authorizedBy: string;
  authorizationNote: string | null;
  enabled: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  mappings: { source: string; destination: string }[];
}

export type NewJob = Omit<JobRecord, 'id' | 'archivedAt' | 'createdAt' | 'updatedAt'>;

export function scheduleToColumns(s: Schedule) {
  return {
    scheduleKind: s.kind,
    scheduleIntervalMinutes: s.kind === 'interval' ? s.minutes : null,
    scheduleTime: s.kind === 'daily' ? s.time : null,
    scheduleCron: s.kind === 'cron' ? s.expression : null,
    scheduleTz: s.kind === 'interval' ? null : s.tz,
  };
}

function rowToSchedule(r: JobRow): Schedule {
  switch (r.scheduleKind) {
    case 'interval': return { kind: 'interval', minutes: r.scheduleIntervalMinutes! };
    case 'daily': return { kind: 'daily', time: r.scheduleTime!, tz: r.scheduleTz! };
    case 'cron': return { kind: 'cron', expression: r.scheduleCron!, tz: r.scheduleTz! };
  }
}

export class JobStore {
  constructor(private readonly db: Db) {}

  /** Runs fn in a transaction holding the write lock (see Db.transaction). Store calls inside fn join it. */
  transaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  private async hydrate(rows: JobRow[]): Promise<JobRecord[]> {
    if (rows.length === 0) return [];
    const maps = await this.db.q
      .select({ jobId: branchMappings.jobId, source: branchMappings.sourceBranch, destination: branchMappings.destinationBranch })
      .from(branchMappings).where(inArray(branchMappings.jobId, rows.map((r) => r.id))).orderBy(asc(branchMappings.position));
    const byJob = new Map<number, { source: string; destination: string }[]>();
    for (const m of maps) {
      const list = byJob.get(m.jobId) ?? [];
      list.push({ source: m.source, destination: m.destination });
      byJob.set(m.jobId, list);
    }
    return rows.map((r) => ({
      id: r.id, name: r.name,
      sourceRepositoryId: r.sourceRepositoryId, sourceCredentialId: r.sourceCredentialId,
      destinationRepositoryId: r.destinationRepositoryId, destinationCredentialId: r.destinationCredentialId,
      destinationOwnership: r.destinationOwnership, allowPublicDestination: r.allowPublicDestination,
      sourceRefPrefix: r.sourceRefPrefix, sourceFetchFirst: r.sourceFetchFirst, watchChanges: r.watchChanges,
      schedule: rowToSchedule(r), scheduleAnchorAt: r.scheduleAnchorAt, nextRunAt: r.nextRunAt,
      authorizedBy: r.authorizedBy, authorizationNote: r.authorizationNote,
      enabled: r.enabled, archivedAt: r.archivedAt, createdAt: r.createdAt, updatedAt: r.updatedAt,
      mappings: byJob.get(r.id) ?? [],
    }));
  }

  async insert(job: NewJob, now: Date): Promise<JobRecord> {
    // Copy columns explicitly: callers can't smuggle in id/createdAt/archivedAt.
    const id = insertId(await this.db.q.insert(jobs).values({
      name: job.name,
      sourceRepositoryId: job.sourceRepositoryId, sourceCredentialId: job.sourceCredentialId,
      destinationRepositoryId: job.destinationRepositoryId, destinationCredentialId: job.destinationCredentialId,
      destinationOwnership: job.destinationOwnership, allowPublicDestination: job.allowPublicDestination,
      sourceRefPrefix: job.sourceRefPrefix, sourceFetchFirst: job.sourceFetchFirst, watchChanges: job.watchChanges,
      ...scheduleToColumns(job.schedule),
      scheduleAnchorAt: job.scheduleAnchorAt, nextRunAt: job.nextRunAt,
      authorizedBy: job.authorizedBy, authorizationNote: job.authorizationNote, enabled: job.enabled,
      createdAt: now, updatedAt: now,
    }));
    await this.replaceMappings(id, job.mappings, now);
    return (await this.get(id))!;
  }

  async get(id: number): Promise<JobRecord | undefined> {
    const rows = await this.db.q.select().from(jobs).where(eq(jobs.id, id)).limit(1);
    return (await this.hydrate(rows))[0];
  }

  async list(includeArchived = false): Promise<JobRecord[]> {
    const q = this.db.q.select().from(jobs);
    return this.hydrate(await (includeArchived ? q : q.where(isNull(jobs.archivedAt))).orderBy(asc(jobs.name), asc(jobs.id)));
  }

  async update(id: number, patch: Partial<Omit<NewJob, 'mappings'>> & { mappings?: NewJob['mappings'] }, now: Date): Promise<JobRecord> {
    const { mappings, schedule, ...rest } = patch;
    const set: Partial<typeof jobs.$inferInsert> = { ...rest, updatedAt: now };
    if (schedule) Object.assign(set, scheduleToColumns(schedule));
    await this.db.q.update(jobs).set(set).where(eq(jobs.id, id));
    if (mappings) await this.replaceMappings(id, mappings, now);
    return (await this.get(id))!;
  }

  private async replaceMappings(jobId: number, mappings: NewJob['mappings'], now: Date): Promise<void> {
    await this.db.q.delete(branchMappings).where(eq(branchMappings.jobId, jobId));
    if (mappings.length === 0) return;
    await this.db.q.insert(branchMappings).values(mappings.map((m, i) => ({
      jobId, sourceBranch: m.source, destinationBranch: m.destination, position: i, createdAt: now,
    })));
  }

  async archive(id: number, now: Date): Promise<void> {
    await this.db.q.update(jobs).set({ archivedAt: now, enabled: false, updatedAt: now }).where(eq(jobs.id, id));
  }

  /** Deletes the job; its branch mappings and run history go with it (ON DELETE CASCADE). Repositories stay. */
  async delete(id: number): Promise<void> {
    await this.db.q.delete(jobs).where(eq(jobs.id, id));
  }

  async setNextRunAt(id: number, at: Date): Promise<void> {
    await this.db.q.update(jobs).set({ nextRunAt: at }).where(eq(jobs.id, id));
  }

  /** Jobs due to run (uses jobs_due_idx). */
  async dueJobs(now: Date): Promise<JobRecord[]> {
    return this.hydrate(await this.db.q.select().from(jobs)
      .where(and(eq(jobs.enabled, true), isNull(jobs.archivedAt), lte(jobs.nextRunAt, now))));
  }

  /** Every mapping of every enabled, active job as a graph edge (for loop detection). */
  async enabledEdges(excludeJobId?: number): Promise<SyncEdge[]> {
    const rows = await this.db.q
      .select({ jobId: jobs.id, src: jobs.sourceRepositoryId, dst: jobs.destinationRepositoryId, s: branchMappings.sourceBranch, d: branchMappings.destinationBranch })
      .from(branchMappings).innerJoin(jobs, eq(jobs.id, branchMappings.jobId))
      .where(and(eq(jobs.enabled, true), isNull(jobs.archivedAt), excludeJobId ? ne(jobs.id, excludeJobId) : undefined));
    return rows.map((r) => ({ from: { repoId: r.src, branch: r.s }, to: { repoId: r.dst, branch: r.d } }));
  }

  /** Destination branches already claimed by other active jobs (FR-JOB-5). */
  async destinationConflicts(destinationRepositoryId: number, branches: string[], excludeJobId?: number): Promise<{ jobId: number; jobName: string; branch: string }[]> {
    if (branches.length === 0) return [];
    return this.db.q
      .select({ jobId: jobs.id, jobName: jobs.name, branch: branchMappings.destinationBranch })
      .from(branchMappings).innerJoin(jobs, eq(jobs.id, branchMappings.jobId))
      .where(and(
        eq(jobs.destinationRepositoryId, destinationRepositoryId),
        isNull(jobs.archivedAt),
        inArray(branchMappings.destinationBranch, branches),
        excludeJobId ? ne(jobs.id, excludeJobId) : undefined,
      ));
  }
}

import { and, eq, lt } from 'drizzle-orm';
import type { RepoInfo } from '../../../ports';
import type { Db } from '../connection';
import { mirrors, repositories } from '../schema';

export type RepositoryRow = typeof repositories.$inferSelect;
export type MirrorRow = typeof mirrors.$inferSelect;

export class RepositoryStore {
  constructor(private readonly db: Db) {}

  /** Inserts or refreshes a repository row from GitHub data (keyed by GitHub's stable repo id). */
  async upsert(info: RepoInfo, now: Date): Promise<RepositoryRow> {
    const values = {
      provider: 'github' as const,
      githubId: info.ref.githubId,
      ownerLogin: info.ref.owner,
      name: info.ref.name,
      ownerType: info.ownerType,
      visibility: info.visibility,
      defaultBranch: info.defaultBranch,
      archived: info.archived,
      lastRefreshedAt: now,
    };
    await this.db.q.insert(repositories).values({ ...values, createdAt: now }).onDuplicateKeyUpdate({ set: values });
    return (await this.getByGithubId(info.ref.githubId))!;
  }

  /** A local folder (absolute path) or a git remote URL (credentials already stripped), keyed by location. */
  async upsertLocation(provider: 'local' | 'git', location: string, name: string, now: Date): Promise<RepositoryRow> {
    await this.db.q.insert(repositories)
      .values({ provider, location, ownerLogin: '', name, lastRefreshedAt: now, createdAt: now })
      .onDuplicateKeyUpdate({ set: { name, lastRefreshedAt: now } });
    return (await this.getByLocation(provider, location))!;
  }

  async get(id: number): Promise<RepositoryRow | undefined> {
    const [row] = await this.db.q.select().from(repositories).where(eq(repositories.id, id)).limit(1);
    return row;
  }

  async getByGithubId(githubId: number): Promise<RepositoryRow | undefined> {
    const [row] = await this.db.q.select().from(repositories).where(and(eq(repositories.provider, 'github'), eq(repositories.githubId, githubId))).limit(1);
    return row;
  }

  async getByLocation(provider: 'local' | 'git', location: string): Promise<RepositoryRow | undefined> {
    const [row] = await this.db.q.select().from(repositories).where(and(eq(repositories.provider, provider), eq(repositories.location, location))).limit(1);
    return row;
  }

  // ---------- mirrors ----------
  async getMirror(repositoryId: number): Promise<MirrorRow | undefined> {
    const [row] = await this.db.q.select().from(mirrors).where(eq(mirrors.repositoryId, repositoryId)).limit(1);
    return row;
  }

  async ensureMirror(repositoryId: number, path: string, now: Date): Promise<MirrorRow> {
    await this.db.q.insert(mirrors)
      .values({ repositoryId, path, status: 'ok', lastUsedAt: now, createdAt: now })
      .onDuplicateKeyUpdate({ set: { lastUsedAt: now } });
    return (await this.getMirror(repositoryId))!;
  }

  async markFetched(repositoryId: number, now: Date): Promise<void> {
    await this.db.q.update(mirrors).set({ lastFetchAt: now, lastUsedAt: now, status: 'ok' }).where(eq(mirrors.repositoryId, repositoryId));
  }

  async markChecked(repositoryId: number, ok: boolean, now: Date): Promise<void> {
    await this.db.q.update(mirrors).set({ lastFsckAt: now, status: ok ? 'ok' : 'corrupt' }).where(eq(mirrors.repositoryId, repositoryId));
  }

  async listMirrors(): Promise<MirrorRow[]> {
    return this.db.q.select().from(mirrors);
  }

  async unusedMirrors(before: Date): Promise<MirrorRow[]> {
    return this.db.q.select().from(mirrors).where(lt(mirrors.lastUsedAt, before));
  }

  async deleteMirror(id: number): Promise<void> {
    await this.db.q.delete(mirrors).where(eq(mirrors.id, id));
  }
}

/** How a repository is shown to the owner: "owner/name" for GitHub, the path or URL otherwise. */
export function repoDisplayName(r: Pick<RepositoryRow, 'provider' | 'ownerLogin' | 'name' | 'location'>): string {
  return r.provider === 'github' ? `${r.ownerLogin}/${r.name}` : (r.location ?? r.name);
}

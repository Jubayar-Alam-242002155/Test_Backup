import { join, resolve } from 'node:path';
import { AesGcmCipher } from '../../src/adapters/crypto/aes-gcm-cipher';
import { InsecureTestHasher } from '../../src/adapters/crypto/argon2-hasher';
import { sql } from 'drizzle-orm';
import { ensureDatabase, openDatabase, runMigrations, type Db, type DbConfig } from '../../src/adapters/db/connection';
import { GitCliOps, writeAskpassScript } from '../../src/adapters/git/git-cli-ops';
import { FakeClock } from '../../src/adapters/system';
import { createContainer } from '../../src/container';
import { silentLogger } from '../../src/logging/logger';
import { FakeGitHub } from './fake-github';
import { GitSandbox } from './git-fixtures';
import { newTestDbName, testServerConfig } from './test-db';

export const MIGRATIONS_DIR = resolve(import.meta.dirname, '../../drizzle');
export const TEST_KEY = Buffer.alloc(32, 7);

let shared: Promise<DbConfig> | undefined;

/** One database per test process, created and migrated once. */
function sharedDatabase(): Promise<DbConfig> {
  shared ??= (async () => {
    const config: DbConfig = { ...testServerConfig(), database: newTestDbName(), connectionLimit: 6 };
    await ensureDatabase(config);
    const db = await openDatabase(config);
    try { await runMigrations(db, MIGRATIONS_DIR); } finally { await db.close(); }
    return config;
  })();
  return shared;
}

/** Empties every table (fast compared to recreating the schema), so each test starts clean. */
async function truncateAll(db: Db): Promise<void> {
  const tables = await db.select<{ t: string }>(sql`SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND TABLE_NAME <> '__drizzle_migrations'`);
  const conn = await db.pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const { t } of tables) await conn.query('TRUNCATE TABLE ??', [t]);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

/** A fully wired GitVault with a real MySQL database, real git, a fake GitHub and a controllable clock. */
export async function testContainer() {
  const sb = new GitSandbox();
  const dbConfig = await sharedDatabase();
  const db = await openDatabase(dbConfig);
  await truncateAll(db);
  const clock = new FakeClock(new Date('2026-12-24T10:00:00.000Z'));
  const github = new FakeGitHub();
  const git = new GitCliOps({ askpassPath: await writeAskpassScript(join(sb.root, 'bin')), allowedProtocols: 'file', logger: silentLogger });
  const c = createContainer({
    db, cipher: new AesGcmCipher(TEST_KEY), hasher: new InsecureTestHasher(), provider: github, git, clock,
    logger: silentLogger, mirrorsDir: join(sb.root, 'mirrors'), appVersion: 'test', minFreeBytes: 0, localRoots: [sb.root],
  });
  return { ...c, db, dbConfig, clock, github, sb, cleanup: async () => { await db.close(); sb.cleanup(); } };
}

export type TestContainer = Awaited<ReturnType<typeof testContainer>>;

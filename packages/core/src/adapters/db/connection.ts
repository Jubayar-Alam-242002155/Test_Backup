import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql, type SQL } from 'drizzle-orm';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import mysql, { type Pool, type ResultSetHeader } from 'mysql2/promise';
import * as schema from './schema';

/** Laravel-style connection settings (DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME, DB_PASSWORD). */
export interface DbConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  /** Pool size. The web and worker processes each have their own pool. */
  connectionLimit?: number;
}

type Orm = MySql2Database<typeof schema>;
type Tx = Parameters<Parameters<Orm['transaction']>[0]>[0];
/** Something queries can run on: the pool, or the current transaction. */
export type Executor = Orm | Tx;

const DB_NAME = /^[A-Za-z0-9_$]{1,64}$/;
const WRITE_LOCK = 'gitvault_write';
const RETRYABLE = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);

/**
 * The database handle shared by all stores.
 *
 * Transactions: `transaction(fn)` runs fn in a MySQL transaction and every store call inside fn
 * (however deep) joins it automatically, through AsyncLocalStorage. So stores keep one simple
 * API: they always use `db.q`. Each transaction takes the named lock `gitvault_write`, so writes
 * that check-then-insert (loop detection, branch conflicts, the scheduler) run one at a time,
 * as they did with SQLite's single writer. Deadlocks and lock wait timeouts are retried.
 */
export class Db {
  private readonly als = new AsyncLocalStorage<Tx>();

  constructor(readonly orm: Orm, readonly pool: Pool, readonly config: DbConfig) {}

  /** The executor for the current context: the open transaction, or the pool. */
  get q(): Executor {
    return this.als.getStore() ?? this.orm;
  }

  get inTransaction(): boolean {
    return this.als.getStore() !== undefined;
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.als.getStore()) return fn(); // nested: join the outer transaction
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.orm.transaction(async (tx) => {
          const [rows] = (await tx.execute(sql`SELECT GET_LOCK(${WRITE_LOCK}, 30) AS ok`)) as unknown as [{ ok: number | null }[]];
          if (rows[0]?.ok !== 1) throw new Error('The database is busy (could not get the write lock). Try again.');
          try {
            return await this.als.run(tx, fn);
          } finally {
            await tx.execute(sql`SELECT RELEASE_LOCK(${WRITE_LOCK})`);
          }
        });
      } catch (e) {
        if (attempt < 3 && RETRYABLE.has(mysqlCode(e) ?? '')) continue;
        throw e;
      }
    }
  }

  /** Raw SELECT; returns the rows. Dates come back as UTC strings ('YYYY-MM-DD hh:mm:ss.sss'): use parseDbDate. */
  async select<T>(query: SQL): Promise<T[]> {
    const [rows] = (await this.q.execute(query)) as unknown as [T[]];
    return rows;
  }

  /** Raw INSERT/UPDATE/DELETE; returns the number of affected rows. */
  async run(query: SQL): Promise<number> {
    return affectedRows(await this.q.execute(query));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/** Affected-row count of a drizzle mysql2 insert/update/delete result. */
export function affectedRows(result: unknown): number {
  const header = (Array.isArray(result) ? result[0] : result) as ResultSetHeader | undefined;
  return header?.affectedRows ?? 0;
}

/** The new AUTO_INCREMENT id of a drizzle mysql2 insert result. */
export function insertId(result: unknown): number {
  const header = (Array.isArray(result) ? result[0] : result) as ResultSetHeader | undefined;
  if (!header?.insertId) throw new Error('INSERT returned no id');
  return header.insertId;
}

/** DATETIME values from raw queries (UTC, no zone) → Date. */
export function parseDbDate(v: string | Date | null): Date | null {
  if (v === null) return null;
  if (v instanceof Date) return v;
  return new Date(`${v.replace(' ', 'T')}Z`);
}

/** The MySQL error code ('ER_DUP_ENTRY', …) of an error, also when drizzle wrapped it. Same names on MariaDB. */
export function mysqlCode(e: unknown): string | undefined {
  for (let cur: unknown = e, depth = 0; cur && depth < 4; depth++) {
    if (typeof cur === 'object' && 'code' in cur && typeof (cur as { code: unknown }).code === 'string') {
      const { code, errno, sqlMessage } = cur as { code: string; errno?: number; sqlMessage?: string };
      // MariaDB reports a failed CHECK as errno 4025, which the MySQL driver names after an unrelated MySQL error.
      if (errno === 4025 && /^CONSTRAINT .* failed/i.test(sqlMessage ?? '')) return 'ER_CHECK_CONSTRAINT_VIOLATED';
      if (code.startsWith('ER_')) return code;
    }
    cur = typeof cur === 'object' && cur !== null && 'cause' in cur ? (cur as { cause: unknown }).cause : undefined;
  }
  return undefined;
}

export const isUniqueViolation = (e: unknown) => mysqlCode(e) === 'ER_DUP_ENTRY';

function assertDbName(name: string): void {
  if (!DB_NAME.test(name)) throw new Error(`DB_DATABASE "${name}" is not a valid database name (letters, digits, _ and $ only).`);
}

/** True when the MySQL server is on this computer, so the connection never crosses a network. */
export function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host);
}

function poolFor(config: DbConfig, withDatabase: boolean): Pool {
  return mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    ...(withDatabase ? { database: config.database } : {}),
    // MySQL 8's default login (caching_sha2_password) needs the server's public key when there is no TLS.
    // Fetching it is only safe where nobody can tamper with the traffic: on this computer.
    allowPublicKeyRetrieval: isLoopbackHost(config.host),
    timezone: 'Z', // every DATETIME is UTC
    charset: 'utf8mb4',
    connectionLimit: config.connectionLimit ?? 10,
    multipleStatements: false,
    enableKeepAlive: true,
  });
}

/** Readable message for "can't connect" problems: they're the most common setup mistake. */
export function describeConnectionError(e: unknown, config: DbConfig): string {
  const code = (e as { code?: string })?.code ?? mysqlCode(e);
  const where = `${config.user}@${config.host}:${config.port}`;
  switch (code) {
    case 'ECONNREFUSED': return `MySQL is not reachable at ${config.host}:${config.port}. Is the MySQL server running? (DB_HOST / DB_PORT in .env)`;
    case 'ER_ACCESS_DENIED_ERROR': return `MySQL refused the login ${where}. Check DB_USERNAME / DB_PASSWORD in .env.`;
    case 'ER_BAD_DB_ERROR': return `The MySQL database "${config.database}" does not exist. The web process creates it on start (or run \`npm run setup\`); otherwise create it in phpMyAdmin, or give ${config.user} the CREATE privilege.`;
    case 'ER_DBACCESS_DENIED_ERROR': return `${config.user} may not use the database "${config.database}". Grant it in phpMyAdmin (User accounts → Edit privileges).`;
    case 'ENOTFOUND': return `The MySQL host "${config.host}" was not found (DB_HOST in .env).`;
    default: return `Could not connect to MySQL at ${where}: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/**
 * Creates the database if it doesn't exist (web process only, like migrations).
 * utf8mb4_bin: git branch names are case-sensitive ("Main" and "main" are different branches).
 */
export async function ensureDatabase(config: DbConfig): Promise<boolean> {
  assertDbName(config.database);
  const pool = poolFor({ ...config, connectionLimit: 1 }, false);
  try {
    const [res] = await pool.query<ResultSetHeader>('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', [config.database]);
    return res.warningStatus === 0; // a warning means it already existed
  } catch (e) {
    throw new Error(describeConnectionError(e, config), { cause: e });
  } finally {
    await pool.end();
  }
}

/** Opens a connection pool and checks that it works (MySQL 8.0.16+ is needed for CHECK constraints). */
export async function openDatabase(config: DbConfig): Promise<Db> {
  assertDbName(config.database);
  const pool = poolFor(config, true);
  try {
    const [rows] = await pool.query<(mysql.RowDataPacket & { v: string })[]>('SELECT VERSION() AS v');
    const version = rows[0]?.v ?? '';
    const [maj = 0, min = 0, patch = 0] = version.split(/[.-]/).map(Number);
    if (/mariadb/i.test(version)) {
      if (maj < 10 || (maj === 10 && min < 5)) throw new Error(`MariaDB ${version} is too old: GitVault needs MariaDB 10.5 or newer, or MySQL 8.0.16 or newer. XAMPP before 8.2 ships MariaDB 10.4: update XAMPP or install MySQL 8.`);
    } else if (maj < 8 || (maj === 8 && min === 0 && patch < 16)) {
      throw new Error(`MySQL ${version} is too old: GitVault needs MySQL 8.0.16 or newer (it relies on CHECK constraints).`);
    }
  } catch (e) {
    await pool.end().catch(() => {});
    if (e instanceof Error && e.message.includes(' is too old: ')) throw e; // version check: already readable
    throw new Error(describeConnectionError(e, config), { cause: e });
  }
  return new Db(drizzle(pool, { schema, mode: 'default' }), pool, config);
}

/**
 * Worker: open the database, waiting while it is not there yet (the web process creates it on
 * first start) or MySQL is still starting. Login and permission errors fail at once.
 */
export async function openDatabaseWhenReady(config: DbConfig, opts: { timeoutMs?: number; onWait?: (reason: string) => void } = {}): Promise<Db> {
  const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
  let told = false;
  for (;;) {
    try {
      return await openDatabase(config);
    } catch (e) {
      const code = mysqlCode((e as Error).cause) ?? (e as { cause?: { code?: string } }).cause?.code;
      const transient = code === 'ER_BAD_DB_ERROR' || code === 'ECONNREFUSED' || code === 'PROTOCOL_CONNECTION_LOST';
      if (!transient || Date.now() > deadline) throw e;
      if (!told) { opts.onWait?.((e as Error).message); told = true; }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

/** Number of migrations shipped with this build (from drizzle's journal). */
export function expectedMigrationCount(migrationsDir: string): number {
  const journal = JSON.parse(readFileSync(join(migrationsDir, 'meta', '_journal.json'), 'utf8')) as { entries: unknown[] };
  return journal.entries.length;
}

export async function appliedMigrationCount(db: Db): Promise<number> {
  const exists = await db.select<{ n: number }>(sql`SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = '__drizzle_migrations'`);
  if (!exists[0]?.n) return 0;
  const rows = await db.select<{ n: number }>(sql`SELECT COUNT(*) AS n FROM __drizzle_migrations`);
  return Number(rows[0]?.n ?? 0);
}

/**
 * Applies pending migrations (web process only, decision A6).
 * Back up the database first when upgrading GitVault (phpMyAdmin → Export, or mysqldump): see docs/12-mysql.md.
 */
export async function runMigrations(db: Db, migrationsDir: string): Promise<{ applied: number }> {
  const before = await appliedMigrationCount(db);
  if (before === 0) {
    // MySQL can't roll back CREATE TABLE: a first setup that failed halfway leaves some tables
    // behind, and every later start would fail on the first one ("Table ... already exists").
    // Never dropped automatically: the database might belong to another app with a "jobs" table.
    const [rows] = await db.pool.query<(mysql.RowDataPacket & { t: string })[]>(
      'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name');
    if (rows.length > 0) {
      const name = db.config.database;
      throw new Error(
        `The database "${name}" already has tables (${rows.map((r) => r.t).join(', ')}) but GitVault was never set up in it. `
        + `Usually an earlier first start stopped halfway. If "${name}" is only for GitVault, delete it `
        + `(phpMyAdmin: select "${name}" → Operations → Drop the database, or: DROP DATABASE \`${name}\`;) and start GitVault again. `
        + `If another program uses it, set DB_DATABASE in .env to a new name instead.`);
    }
  }
  try {
    await migrate(db.orm, { migrationsFolder: migrationsDir });
  } catch (e) {
    // Drizzle's message is only the SQL that failed; the server's reason is in the cause.
    const reason = sqlReason(e);
    const [rows] = await db.pool.query<(mysql.RowDataPacket & { v: string })[]>('SELECT VERSION() AS v').catch(() => [[] as never[]]);
    const server = rows[0]?.v ? ` on ${/mariadb/i.test(rows[0].v) ? 'MariaDB' : 'MySQL'} ${rows[0].v}` : '';
    throw new Error(`Could not create GitVault's tables${server}: ${reason ?? (e instanceof Error ? e.message : String(e))}`, { cause: e });
  }
  return { applied: (await appliedMigrationCount(db)) - before };
}

/** The database server's own error ("Unknown column ...", code ER_...) from a wrapped query error. */
export function sqlReason(e: unknown): string | null {
  for (let cur: unknown = e, i = 0; cur && i < 5; cur = (cur as { cause?: unknown }).cause, i++) {
    const m = cur as { sqlMessage?: string; code?: string };
    if (m.sqlMessage) return m.code ? `${m.sqlMessage} (${m.code})` : m.sqlMessage;
  }
  return null;
}

/** Worker: wait until the web process has migrated the schema to the version this build expects. */
export async function waitForSchema(db: Db, migrationsDir: string, timeoutMs = 60_000): Promise<void> {
  const expected = expectedMigrationCount(migrationsDir);
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const applied = await appliedMigrationCount(db);
    if (applied === expected) return;
    if (applied > expected) throw new Error(`Database schema (${applied} migrations) is newer than this worker (${expected}). Update the worker.`);
    if (Date.now() > deadline) throw new Error(`Timed out waiting for database migrations (${applied}/${expected}). Is the web service running?`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Resolves the migrations folder: explicit config, else common locations. */
export function resolveMigrationsDir(configured: string | undefined, candidates: string[]): string {
  for (const dir of configured ? [configured] : candidates) {
    try {
      readFileSync(join(dir, 'meta', '_journal.json'));
      return dir;
    } catch { /* try the next one */ }
  }
  throw new Error(`Database migrations not found (looked in: ${(configured ? [configured] : candidates).join(', ')}).`);
}

/** Tables left out of a data export: sessions and login attempts are short-lived and only matter on this machine. */
const EXPORT_SKIP = new Set(['sessions', 'login_attempts', '__drizzle_migrations']);

/**
 * A data-only SQL export of the GitVault database, for "Download backup" in Settings.
 * Restore: create an empty database, start GitVault once so it creates the tables, stop it,
 * then import this file (phpMyAdmin → Import, or `mysql gitvault < file.sql`). Generated
 * columns are skipped (MySQL recomputes them). Dates are exported as stored (UTC).
 */
export async function exportData(db: Db): Promise<string> {
  const conn = await db.pool.getConnection();
  try {
    const [tables] = (await conn.query(
      `SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`,
    )) as unknown as [{ t: string }[]];
    const out = [
      `-- GitVault data export, ${new Date().toISOString()}`,
      '-- Contains encrypted tokens: keep it as private as the master key.',
      '-- Restore into a database whose tables GitVault has already created (data only).',
      'SET NAMES utf8mb4;',
      'SET FOREIGN_KEY_CHECKS = 0;',
      "SET time_zone = '+00:00';",
      '',
    ];
    for (const { t } of tables) {
      if (EXPORT_SKIP.has(t)) continue;
      const [cols] = (await conn.query(
        `SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND EXTRA NOT LIKE '%GENERATED%' ORDER BY ORDINAL_POSITION`,
        [t],
      )) as unknown as [{ c: string }[]];
      const names = cols.map((x) => x.c);
      out.push(`DELETE FROM ${mysql.escapeId(t)};`);
      const [rows] = (await conn.query({ sql: `SELECT ${names.map((n) => mysql.escapeId(n)).join(', ')} FROM ${mysql.escapeId(t)}`, dateStrings: true, rowsAsArray: true })) as unknown as [unknown[][]];
      const head = `INSERT INTO ${mysql.escapeId(t)} (${names.map((n) => mysql.escapeId(n)).join(', ')}) VALUES`;
      for (let i = 0; i < rows.length; i += 200) {
        const values = rows.slice(i, i + 200).map((r) => `(${r.map((v) => mysql.escape(v as never)).join(', ')})`);
        out.push(`${head}\n${values.join(',\n')};`);
      }
      out.push('');
    }
    out.push('SET FOREIGN_KEY_CHECKS = 1;', '');
    return out.join('\n');
  } finally {
    conn.release();
  }
}

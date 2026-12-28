import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  AesGcmCipher, Argon2Hasher, createContainer, createLogger, GitCliOps, GitHubRestProvider, loadConfig, loadEnvFile,
  nodeDiskSpace, openDatabaseWhenReady, resolveMigrationsDir, systemClock, waitForSchema, writeAskpassScript,
} from '@gitvault/core';
import { Worker } from './loops';

const VERSION = process.env.GITVAULT_VERSION ?? '0.1.0';

/** Composition root of the worker process. It never migrates (A6): it waits for web to do it. */
async function main(): Promise<void> {
  const envFile = loadEnvFile(); // ./.env, if present (never overrides real environment variables)
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel, name: 'gitvault-worker' });
  if (envFile) logger.info('settings loaded', { file: envFile });
  const here = import.meta.dirname;
  const migrationsDir = resolveMigrationsDir(config.migrationsDir, [resolve(here, '../drizzle'), resolve(here, '../../../packages/core/drizzle')]);

  const db = await openDatabaseWhenReady(
    { host: config.db.host, port: config.db.port, database: config.db.database, user: config.db.user, password: config.db.password, connectionLimit: config.workerConcurrency + 3 },
    { onWait: (reason) => logger.info('waiting for the database', { reason }) },
  );
  logger.info('waiting for database schema');
  await waitForSchema(db, migrationsDir);

  await mkdir(config.mirrorsDir, { recursive: true, mode: 0o700 }); // mirrors contain source code: owner-only

  const cipher = AesGcmCipher.fromFile(config.masterKeyFile);
  const provider = new GitHubRestProvider({ apiUrl: config.githubApiUrl, webUrl: config.githubWebUrl, logger });
  const git = new GitCliOps({ askpassPath: config.askpassPath ?? (await writeAskpassScript(join(tmpdir(), `gitvault-askpass-${process.pid}`))), allowedProtocols: config.gitAllowedProtocols, logger });
  const container = createContainer({
    db, cipher, hasher: new Argon2Hasher(), provider, git, clock: systemClock, logger, disk: nodeDiskSpace,
    mirrorsDir: config.mirrorsDir, ...(config.localRoots ? { localRoots: config.localRoots } : {}), appVersion: VERSION, minFreeBytes: config.minFreeDiskBytes,
    defaults: { runRetentionDays: config.runRetentionDays, stepRetentionDays: config.stepRetentionDays, credentialExpiryWarningDays: 14 },
  });

  const worker = new Worker(container, logger, { concurrency: config.workerConcurrency, version: VERSION });
  await worker.start();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('worker stopping: no new backups will start');
    const clean = await worker.stop(50_000); // compose stop_grace_period is 60 s
    if (!clean) logger.warn('backups still running at shutdown; they will be marked interrupted and retried');
    await db.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  // Wrapped errors keep the real reason (e.g. the database server's message) in `cause`.
  for (let cur = (e as { cause?: unknown })?.cause, i = 0; cur && i < 4; cur = (cur as { cause?: unknown }).cause, i++) {
    const reason = (cur as { sqlMessage?: string; message?: string }).sqlMessage ?? (cur as Error).message;
    if (reason && !(e as Error).message?.includes(reason)) console.error(`  caused by: ${reason}`);
  }
  process.exit(1);
});

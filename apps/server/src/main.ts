import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  AesGcmCipher, Argon2Hasher, createContainer, createLogger, GitCliOps, GitHubRestProvider, lanAddresses, loadConfig, loadEnvFile,
  nodeDiskSpace, ensureDatabase, openDatabase, resolveMigrationsDir, runMigrations, systemClock, writeAskpassScript,
} from '@gitvault/core';
import { createApp } from './app';
import { APP_VERSION } from './version';

/** Composition root of the web process (module design §8.3). */
async function main(): Promise<void> {
  const envFile = loadEnvFile(); // ./.env, if present (never overrides real environment variables)
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel, name: 'gitvault-web' });
  if (envFile) logger.info('settings loaded', { file: envFile });
  const here = import.meta.dirname;
  const migrationsDir = resolveMigrationsDir(config.migrationsDir, [resolve(here, '../drizzle'), resolve(here, '../../../packages/core/drizzle')]);

  const dbConfig = { host: config.db.host, port: config.db.port, database: config.db.database, user: config.db.user, password: config.db.password };
  if (await ensureDatabase(dbConfig)) logger.info('database created', { database: dbConfig.database });
  const db = await openDatabase(dbConfig);
  const { applied } = await runMigrations(db, migrationsDir); // A6: only web migrates
  if (applied > 0) logger.info('database migrated', { applied, database: dbConfig.database });

  const cipher = AesGcmCipher.fromFile(config.masterKeyFile);
  const provider = new GitHubRestProvider({ apiUrl: config.githubApiUrl, webUrl: config.githubWebUrl, logger });
  const git = new GitCliOps({ askpassPath: config.askpassPath ?? (await writeAskpassScript(join(tmpdir(), `gitvault-askpass-${process.pid}`))), allowedProtocols: config.gitAllowedProtocols, logger });
  const container = createContainer({
    db, cipher, hasher: new Argon2Hasher(), provider, git, clock: systemClock, logger, disk: nodeDiskSpace,
    mirrorsDir: config.mirrorsDir, ...(config.localRoots ? { localRoots: config.localRoots } : {}), appVersion: APP_VERSION, auth: { sessionIdleMs: config.sessionIdleMs },
    minFreeBytes: config.minFreeDiskBytes,
    defaults: { runRetentionDays: config.runRetentionDays, stepRetentionDays: config.stepRetentionDays, credentialExpiryWarningDays: 14 },
  });

  // dist/server/main.mjs → dist/web; dev (tsx) → apps/web/dist
  const webDist = config.webDist ?? [resolve(here, '../web'), resolve(here, '../../web/dist')].find((p) => existsSync(join(p, 'index.html')));
  if (!webDist) logger.warn('web UI not built: only the API is served');
  const app = createApp(container, { allowedHosts: config.allowedHosts, lan: config.lan ? { port: config.port } : undefined, appVersion: APP_VERSION, webDist, logger });
  const server = app.listen(config.port, config.bindHost, () => {
    const lan = config.lan ? lanAddresses().map((a) => `${a.ip}:${config.port}`) : [];
    logger.info('GitVault web started', { port: config.port, bindHost: config.bindHost, version: APP_VERSION, allowedHosts: config.allowedHosts, ...(config.lan ? { lanHosts: lan } : {}) });
    if (config.lan && config.bindHost === '127.0.0.1') logger.warn('GITVAULT_LAN is on but GITVAULT_BIND_HOST=127.0.0.1: other devices cannot connect. Remove GITVAULT_BIND_HOST or set it to 0.0.0.0.');
  });

  const shutdown = () => {
    logger.info('shutting down web');
    server.close(() => {
      void db.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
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

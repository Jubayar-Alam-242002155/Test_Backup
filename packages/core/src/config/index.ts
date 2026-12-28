import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { z } from 'zod';

const intFromEnv = (def: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(def);

const schema = z.object({
  GITVAULT_PORT: intFromEnv(8080, 1, 65535),
  // Defaults suit a normal install on a PC (paths relative to the folder GitVault is started from).
  // The Docker image sets its own values (see Dockerfile).
  /** Unset: 127.0.0.1, or 0.0.0.0 when GITVAULT_LAN is on. */
  GITVAULT_BIND_HOST: z.string().optional(),
  /** Open GitVault from other devices on the home network (a phone): listen on every interface and accept this PC's LAN addresses. */
  GITVAULT_LAN: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
    z.enum(['true', 'false', '1', '0', 'yes', 'no', ''], { message: 'Use true or false.' }).default('false'),
  ).transform((v) => v === 'true' || v === '1' || v === 'yes'),
  /** Default: localhost:<port>,127.0.0.1:<port>. */
  GITVAULT_ALLOWED_HOSTS: z.string().optional(),
  // Database: Laravel-style names. Only MySQL (8.0.16+) / MariaDB are supported.
  DB_CONNECTION: z.enum(['mysql', 'mariadb'], { message: 'Only "mysql" is supported (MariaDB also works as "mariadb").' }).default('mysql'),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: intFromEnv(3306, 1, 65535),
  DB_DATABASE: z.string().regex(/^[A-Za-z0-9_$]{1,64}$/, 'Letters, digits, _ and $ only.').default('gitvault'),
  DB_USERNAME: z.string().min(1).default('root'),
  DB_PASSWORD: z.string().default(''),
  GITVAULT_MIRRORS_DIR: z.string().default('./data/mirrors'),
  GITVAULT_MASTER_KEY_FILE: z.string().default('./data/master_key'),
  GITVAULT_MIGRATIONS_DIR: z.string().optional(),
  GITVAULT_ASKPASS_PATH: z.string().optional(),
  GITVAULT_WEB_DIST: z.string().optional(),
  GITVAULT_WORKER_CONCURRENCY: intFromEnv(2, 1, 8),
  GITVAULT_MIN_FREE_DISK_MB: intFromEnv(1024, 0, 1_000_000),
  GITVAULT_SESSION_IDLE_HOURS: intFromEnv(12, 1, 24 * 7),
  GITVAULT_RUN_RETENTION_DAYS: intFromEnv(180, 30, 3650),
  GITVAULT_STEP_RETENTION_DAYS: intFromEnv(30, 7, 365),
  /** Comma-separated absolute folders local sources may live in. Default: the home folder. */
  GITVAULT_LOCAL_ROOTS: z.string().optional(),
  GITVAULT_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Only for tests/development against local bare repos. Never set in production. */
  GITVAULT_GIT_ALLOWED_PROTOCOLS: z.string().default('https'),
  GITVAULT_GITHUB_API_URL: z.string().url().default('https://api.github.com'),
  GITVAULT_GITHUB_WEB_URL: z.string().url().default('https://github.com'),
});

export interface AppConfig {
  port: number;
  bindHost: string;
  allowedHosts: string[];
  /** Also accept this PC's private LAN addresses (and <hostname>.local) as host names. */
  lan: boolean;
  db: { connection: 'mysql' | 'mariadb'; host: string; port: number; database: string; user: string; password: string };
  mirrorsDir: string;
  masterKeyFile: string;
  migrationsDir: string | undefined;
  askpassPath: string | undefined;
  webDist: string | undefined;
  workerConcurrency: number;
  minFreeDiskBytes: number;
  sessionIdleMs: number;
  runRetentionDays: number;
  stepRetentionDays: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  localRoots: string[] | undefined;
  gitAllowedProtocols: string;
  githubApiUrl: string;
  githubWebUrl: string;
}

/** Parses and validates environment variables. Throws one readable error listing every problem. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid GitVault configuration:\n${problems}`);
  }
  const e = parsed.data;
  const allowedHosts = e.GITVAULT_ALLOWED_HOSTS ?? `localhost:${e.GITVAULT_PORT},127.0.0.1:${e.GITVAULT_PORT}`;
  const path = (p: string) => resolvePath(p);
  const optionalPath = (p: string | undefined) => (p ? resolvePath(p) : undefined);
  return {
    port: e.GITVAULT_PORT,
    bindHost: e.GITVAULT_BIND_HOST || (e.GITVAULT_LAN ? '0.0.0.0' : '127.0.0.1'),
    lan: e.GITVAULT_LAN,
    allowedHosts: allowedHosts.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean),
    db: { connection: e.DB_CONNECTION, host: e.DB_HOST, port: e.DB_PORT, database: e.DB_DATABASE, user: e.DB_USERNAME, password: e.DB_PASSWORD },
    mirrorsDir: path(e.GITVAULT_MIRRORS_DIR),
    masterKeyFile: path(e.GITVAULT_MASTER_KEY_FILE),
    migrationsDir: optionalPath(e.GITVAULT_MIGRATIONS_DIR),
    askpassPath: optionalPath(e.GITVAULT_ASKPASS_PATH),
    webDist: optionalPath(e.GITVAULT_WEB_DIST),
    workerConcurrency: e.GITVAULT_WORKER_CONCURRENCY,
    minFreeDiskBytes: e.GITVAULT_MIN_FREE_DISK_MB * 1024 * 1024,
    sessionIdleMs: e.GITVAULT_SESSION_IDLE_HOURS * 3_600_000,
    runRetentionDays: e.GITVAULT_RUN_RETENTION_DAYS,
    stepRetentionDays: e.GITVAULT_STEP_RETENTION_DAYS,
    logLevel: e.GITVAULT_LOG_LEVEL,
    localRoots: e.GITVAULT_LOCAL_ROOTS?.split(',').map((r) => r.trim()).filter(Boolean).map(path),
    gitAllowedProtocols: e.GITVAULT_GIT_ALLOWED_PROTOCOLS,
    githubApiUrl: e.GITVAULT_GITHUB_API_URL.replace(/\/$/, ''),
    githubWebUrl: e.GITVAULT_GITHUB_WEB_URL.replace(/\/$/, ''),
  };
}

/** "~/x" → home folder; relative paths → relative to the folder GitVault was started from. */
export function resolvePath(p: string, cwd = process.cwd()): string {
  const expanded = p === '~' ? homedir() : p.startsWith('~/') ? resolve(homedir(), p.slice(2)) : p;
  return isAbsolute(expanded) ? resolve(expanded) : resolve(cwd, expanded);
}

/**
 * Reads settings from a .env file (default: ./.env, or the file named by GITVAULT_ENV_FILE) into `env`.
 * Variables that are already set win, so the real environment and Docker always override the file.
 * A missing file is fine (Docker doesn't use one). Returns the file read, or null.
 */
export function loadEnvFile(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string | null {
  const named = env.GITVAULT_ENV_FILE;
  const file = resolvePath(named ?? '.env', cwd);
  if (!existsSync(file)) {
    if (named) throw new Error(`GITVAULT_ENV_FILE points to ${file}, which does not exist.`);
    return null;
  }
  const values = parseEnv(readFileSync(file, 'utf8'));
  for (const [key, value] of Object.entries(values)) {
    if (env[key] === undefined) env[key] = value;
  }
  return file;
}

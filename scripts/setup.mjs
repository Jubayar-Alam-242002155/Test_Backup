#!/usr/bin/env node
// First-time setup for running GitVault without Docker:
//   1. copies .env.example to .env (if .env doesn't exist yet),
//   2. creates the data folders and the master key named in .env (if missing),
//   3. connects to MySQL with the DB_* settings and creates the database (if missing).
// Safe to run again: it never overwrites an existing .env or key.
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const envPath = join(root, '.env');
const examplePath = join(root, '.env.example');

const toPath = (p) => {
  const x = p === '~' ? homedir() : p.startsWith('~/') ? join(homedir(), p.slice(2)) : p;
  return isAbsolute(x) ? x : resolve(root, x);
};

if (existsSync(envPath)) {
  console.log('✓ .env already exists (left unchanged)');
} else {
  copyFileSync(examplePath, envPath);
  console.log('✓ created .env from .env.example — edit it to change the port or folders');
}

const env = { ...parseEnv(readFileSync(envPath, 'utf8')), ...process.env };
const mirrors = toPath(env.GITVAULT_MIRRORS_DIR ?? './data/mirrors');
const keyFile = toPath(env.GITVAULT_MASTER_KEY_FILE ?? './data/master_key');

for (const dir of [mirrors, dirname(keyFile)]) mkdirSync(dir, { recursive: true, mode: 0o700 });
console.log(`✓ data folders ready (${mirrors})`);

if (existsSync(keyFile)) {
  console.log(`✓ master key already exists (${keyFile})`);
} else {
  writeFileSync(keyFile, `${randomBytes(32).toString('base64')}\n`, { mode: 0o600, flag: 'wx' });
  console.log(`✓ created the master key: ${keyFile}`);
  console.log('  Back it up somewhere safe. Without it, saved GitHub tokens cannot be decrypted.');
}

const db = {
  host: env.DB_HOST || '127.0.0.1',
  port: Number(env.DB_PORT || 3306),
  user: env.DB_USERNAME || 'root',
  password: env.DB_PASSWORD ?? '',
  database: env.DB_DATABASE || 'gitvault',
};
if (!/^[A-Za-z0-9_$]{1,64}$/.test(db.database)) {
  console.error(`✗ DB_DATABASE "${db.database}": use letters, digits, _ and $ only.`);
  process.exit(1);
}
try {
  const { default: mysql } = await import('mysql2/promise');
  // Same rule as isLoopbackHost() in packages/core: MySQL 8's default login needs this, and it is only safe on this computer.
  const allowPublicKeyRetrieval = db.host === 'localhost' || db.host === '::1' || /^127(\.\d{1,3}){3}$/.test(db.host);
  const conn = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, allowPublicKeyRetrieval });
  try {
    await conn.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_bin', [db.database]);
    console.log(`✓ MySQL reachable at ${db.host}:${db.port}; database "${db.database}" is ready`);
  } finally {
    await conn.end();
  }
} catch (e) {
  console.error(`✗ Could not connect to MySQL at ${db.host}:${db.port} as "${db.user}": ${e.message}`);
  console.error('  Start MySQL (e.g. `sudo systemctl start mysql`, or XAMPP/Laragon on Windows) and check DB_* in .env, then run `npm run setup` again.');
  process.exitCode = 1;
}

const built = existsSync(join(root, 'dist', 'server', 'main.mjs'));
console.log(`\nNext: ${built ? '' : 'npm run build, then '}npm start  →  http://127.0.0.1:${env.GITVAULT_PORT ?? 8080}`);

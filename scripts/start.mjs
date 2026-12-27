#!/usr/bin/env node
// Starts GitVault without Docker: the web server and the backup worker, in one terminal.
// Both read ./.env. Ctrl+C stops both (running backups get up to 50 s to finish).
// When the web app answers, the address to open in the browser is printed.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const parts = { web: 'dist/server/main.mjs', worker: 'dist/worker/main.mjs' };

for (const file of Object.values(parts)) {
  if (!existsSync(join(root, file))) {
    console.error(`GitVault is not built yet (${file} is missing). Run: npm run build`);
    process.exit(1);
  }
}

const children = new Map();
let stopping = false;

const stopAll = (signal = 'SIGTERM') => {
  if (stopping) return;
  stopping = true;
  for (const child of children.values()) if (child.exitCode === null) child.kill(signal);
};

const start = (name, file) => {
  const child = spawn(process.execPath, [file], { cwd: root, stdio: 'inherit', env: process.env });
  children.set(name, child);
  child.on('exit', (code, signal) => {
    children.delete(name);
    if (!stopping) {
      console.error(`\n${name} stopped (${signal ?? `exit code ${code}`}); stopping GitVault.`);
      process.exitCode = code || 1;
      stopAll();
    }
  });
};

// The web process applies database migrations; the worker waits for them by itself.
start('web', parts.web);
start('worker', parts.worker);

// ---- tell the user where GitVault is running
// Same settings as the server: real environment variables first, then .env (or GITVAULT_ENV_FILE).
function settings() {
  const file = process.env.GITVAULT_ENV_FILE ? (isAbsolute(process.env.GITVAULT_ENV_FILE) ? process.env.GITVAULT_ENV_FILE : resolve(root, process.env.GITVAULT_ENV_FILE)) : join(root, '.env');
  let fromFile = {};
  try { fromFile = parseEnv(readFileSync(file, 'utf8')); } catch { /* no .env: defaults */ }
  return { ...fromFile, ...process.env };
}

const env = settings();
const port = Number(env.GITVAULT_PORT || 8080);
const bindHost = env.GITVAULT_BIND_HOST || '127.0.0.1';
const hosts = (env.GITVAULT_ALLOWED_HOSTS || `localhost:${port},127.0.0.1:${port}`).split(',').map((h) => h.trim()).filter(Boolean);
const probeHost = bindHost === '0.0.0.0' || bindHost === '::' ? '127.0.0.1' : bindHost;

async function announceWhenReady() {
  const deadline = Date.now() + 120_000;
  while (!stopping && Date.now() < deadline) {
    try {
      const res = await fetch(`http://${probeHost.includes(':') ? `[${probeHost}]` : probeHost}:${port}/api/health`, { headers: { Host: hosts[0] ?? `127.0.0.1:${port}` } });
      if (res.ok) {
        const health = await res.json().catch(() => ({}));
        const green = (t) => (process.stdout.isTTY ? `\x1b[32m${t}\x1b[0m` : t);
        const bold = (t) => (process.stdout.isTTY ? `\x1b[1m${t}\x1b[0m` : t);
        const lines = [
          '',
          green(bold(`  ✓ GitVault is running${health.version ? ` (v${health.version})` : ''}`)),
          '',
          ...hosts.map((h, i) => `  ${i === 0 ? 'Open:   ' : '        '}${bold(`http://${h}`)}`),
          `  Port:   ${port}   (listening on ${bindHost}${bindHost === '127.0.0.1' ? ', this computer only' : ''})`,
          `  Worker: ${health.worker?.healthy ? 'online' : 'starting…'}`,
          '',
          '  Press Ctrl+C to stop.',
          '',
        ];
        console.log(lines.join('\n'));
        return;
      }
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!stopping) console.error(`\nGitVault did not answer on port ${port} within 2 minutes. Check the messages above.`);
}
void announceWhenReady();

process.on('SIGINT', () => stopAll('SIGTERM'));
process.on('SIGTERM', () => stopAll('SIGTERM'));

#!/usr/bin/env node
// Starts GitVault without Docker: the web server and the backup worker, in one terminal.
// Both read ./.env. Ctrl+C stops both (running backups get up to 50 s to finish).
// When the web app answers, the addresses to open are printed (with GITVAULT_LAN=true, also the
// addresses a phone on the same Wi-Fi can use).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { hostname, networkInterfaces } from 'node:os';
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
const lanOn = ['true', '1', 'yes'].includes(String(env.GITVAULT_LAN ?? '').trim().toLowerCase());
const bindHost = env.GITVAULT_BIND_HOST || (lanOn ? '0.0.0.0' : '127.0.0.1');
const listensEverywhere = bindHost === '0.0.0.0' || bindHost === '::';

// This PC's addresses on the home network (same rules as lanAddresses() in packages/core/src/net/lan.ts).
function lanAddresses() {
  const isPrivate = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  const virtual = /^(docker|br-|virbr|veth|vmnet|vboxnet|lxc|lxd|cni|flannel|tailscale|zt)/;
  const found = [];
  for (const [iface, infos] of Object.entries(networkInterfaces())) {
    for (const info of infos ?? []) if (info.family === 'IPv4' && !info.internal && isPrivate(info.address)) found.push({ iface, ip: info.address, virtual: virtual.test(iface) });
  }
  return found.sort((a, b) => Number(a.virtual) - Number(b.virtual));
}
const mdns = (() => {
  const n = hostname().trim().toLowerCase().replace(/\.local$/, '');
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(n) ? `${n}.local` : null;
})();
const hosts = (env.GITVAULT_ALLOWED_HOSTS || `localhost:${port},127.0.0.1:${port}`).split(',').map((h) => h.trim()).filter(Boolean);
const probeHost = bindHost === '0.0.0.0' || bindHost === '::' ? '127.0.0.1' : bindHost;

/** The "open it on your phone" part of the start message. */
function phoneLines(bold, dim) {
  if (!lanOn) {
    return ['', dim('  Phone:          off. To open GitVault from a phone on the same Wi-Fi,'), dim('                  set GITVAULT_LAN=true in .env and restart.')];
  }
  if (!listensEverywhere) {
    return ['', `  Phone:          GITVAULT_LAN is on, but GitVault only listens on ${bindHost}.`, '                  Remove GITVAULT_BIND_HOST from .env (or set it to 0.0.0.0) and restart.'];
  }
  const addrs = lanAddresses();
  if (addrs.length === 0) return ['', '  Phone:          no home-network address found. Is this PC connected to Wi-Fi or a router?'];
  return [
    '',
    ...addrs.map((a, i) => `  ${i === 0 ? 'Phone (Wi-Fi):  ' : '                '}${a.virtual ? dim(`http://${a.ip}:${port}   ${a.iface}, virtual, not reachable from a phone`) : `${bold(`http://${a.ip}:${port}`)}   ${dim(a.iface)}`}`),
    ...(mdns ? [`                  ${bold(`http://${mdns}:${port}`)}   ${dim('name, if your network supports it')}`] : []),
    dim('                  The phone must be on the same network. Can\'t connect? Allow the port in'),
    dim(`                  this PC's firewall (Ubuntu: sudo ufw allow ${port}/tcp).`),
  ];
}

async function announceWhenReady() {
  const deadline = Date.now() + 120_000;
  while (!stopping && Date.now() < deadline) {
    try {
      const res = await fetch(`http://${probeHost.includes(':') ? `[${probeHost}]` : probeHost}:${port}/api/health`, { headers: { Host: hosts[0] ?? `127.0.0.1:${port}` } });
      if (res.ok) {
        const health = await res.json().catch(() => ({}));
        const green = (t) => (process.stdout.isTTY ? `\x1b[32m${t}\x1b[0m` : t);
        const bold = (t) => (process.stdout.isTTY ? `\x1b[1m${t}\x1b[0m` : t);
        const dim = (t) => (process.stdout.isTTY ? `\x1b[2m${t}\x1b[0m` : t);
        const lines = [
          '',
          green(bold(`  ✓ GitVault is running${health.version ? ` (v${health.version})` : ''}`)),
          '',
          ...hosts.map((h, i) => `  ${i === 0 ? 'This computer:  ' : '                '}${bold(`http://${h}`)}`),
          ...phoneLines(bold, dim),
          '',
          `  Port:   ${port}   (listening on ${bindHost}${bindHost === '127.0.0.1' ? ', this computer only' : listensEverywhere ? ', every network' : ''})`,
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

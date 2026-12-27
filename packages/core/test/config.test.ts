import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, loadEnvFile, resolvePath } from '../src/config';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'gv-config-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('configuration', () => {
  it('defaults suit a PC install: localhost only, data next to the app', () => {
    const c = loadConfig({});
    expect(c.port).toBe(8080);
    expect(c.bindHost).toBe('127.0.0.1');
    expect(c.allowedHosts).toEqual(['localhost:8080', '127.0.0.1:8080']);
    expect(c.db).toEqual({ connection: 'mysql', host: '127.0.0.1', port: 3306, database: 'gitvault', user: 'root', password: '' });
    expect(c.masterKeyFile).toBe(join(process.cwd(), 'data/master_key'));
  });

  it('allowed hosts follow the port unless set explicitly', () => {
    expect(loadConfig({ GITVAULT_PORT: '9090' }).allowedHosts).toEqual(['localhost:9090', '127.0.0.1:9090']);
    expect(loadConfig({ GITVAULT_PORT: '9090', GITVAULT_ALLOWED_HOSTS: 'vault.lan:9090' }).allowedHosts).toEqual(['vault.lan:9090']);
  });

  it('resolves ~ and relative paths', () => {
    expect(resolvePath('~/x/db.sqlite')).toBe(join(homedir(), 'x/db.sqlite'));
    expect(resolvePath('./data', '/opt/gitvault')).toBe('/opt/gitvault/data');
    expect(resolvePath('/abs/../abs2')).toBe('/abs2');
  });

  it('reports every invalid setting at once', () => {
    expect(() => loadConfig({ GITVAULT_PORT: 'abc', GITVAULT_LOG_LEVEL: 'loud' })).toThrow(/GITVAULT_PORT[\s\S]*GITVAULT_LOG_LEVEL/);
  });
});

describe('.env file', () => {
  it('fills in missing variables but never overrides real ones', () => {
    writeFileSync(join(dir, '.env'), '# comment\nGITVAULT_PORT=9191\nGITVAULT_LOG_LEVEL="debug"\n');
    const env: NodeJS.ProcessEnv = { GITVAULT_LOG_LEVEL: 'warn' };
    expect(loadEnvFile(env, dir)).toBe(join(dir, '.env'));
    expect(env.GITVAULT_PORT).toBe('9191');
    expect(env.GITVAULT_LOG_LEVEL).toBe('warn');
  });

  it('a missing .env is fine; a missing GITVAULT_ENV_FILE is an error', () => {
    expect(loadEnvFile({}, dir)).toBeNull();
    expect(() => loadEnvFile({ GITVAULT_ENV_FILE: 'nope.env' }, dir)).toThrow(/does not exist/);
  });

  it('.env.example is valid and gives the documented defaults', () => {
    const env: NodeJS.ProcessEnv = { GITVAULT_ENV_FILE: join(import.meta.dirname, '../../../.env.example') };
    loadEnvFile(env);
    const c = loadConfig(env);
    expect(c.port).toBe(8080);
    expect(c.bindHost).toBe('127.0.0.1');
    expect(c.workerConcurrency).toBe(2);
  });
});

import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';
import type { DbConfig } from '../../src/adapters/db/connection';

/**
 * Tests use a real MySQL server (the same one as development, DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD,
 * defaulting to root@127.0.0.1:3306 with no password). Each test process gets its own throwaway
 * database `gitvault_test_<pid>_<random>`; the global teardown drops every `gitvault_test_%` database.
 */
export const TEST_DB_PREFIX = 'gitvault_test_';

export function testServerConfig(): Omit<DbConfig, 'database'> {
  return {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USERNAME ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
  };
}

export function newTestDbName(): string {
  return `${TEST_DB_PREFIX}${process.pid}_${randomBytes(3).toString('hex')}`;
}

export async function dropTestDatabases(): Promise<void> {
  const conn = await mysql.createConnection({ ...testServerConfig() });
  try {
    const [rows] = (await conn.query('SHOW DATABASES LIKE ?', [`${TEST_DB_PREFIX}%`])) as unknown as [Record<string, string>[]];
    for (const row of rows) await conn.query('DROP DATABASE IF EXISTS ??', [Object.values(row)[0]]);
  } finally {
    await conn.end();
  }
}

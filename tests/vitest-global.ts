import { dropTestDatabases } from '../packages/core/test/helpers/test-db';

/** Drops leftover test databases before the run and after it. */
export async function setup(): Promise<void> {
  await dropTestDatabases();
}

export async function teardown(): Promise<void> {
  await dropTestDatabases();
}

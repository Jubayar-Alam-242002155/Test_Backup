import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'mysql',
  schema: './packages/core/src/adapters/db/schema.ts',
  out: './packages/core/drizzle',
});

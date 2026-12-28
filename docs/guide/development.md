[← Back to the README](../../README.md)

# Development

For anyone who wants to change GitVault's code. Do the normal [setup](../../README.md#setup) first.

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict) on Node.js 24 |
| API | Express 5, zod validation, helmet |
| UI | React 19, Vite, Tailwind CSS 4, TanStack Query, React Router, react-hook-form |
| Git | The real `git` CLI, run with `spawn` (argument arrays, no shell); credentials via askpass |
| Database | MySQL 8 / MariaDB (mysql2) with Drizzle ORM and SQL migrations; see [12-mysql.md](../12-mysql.md) |
| Security | AES-256-GCM, Argon2id, HttpOnly SameSite=Strict sessions |
| Packaging | One Docker image; web and worker via Docker Compose; esbuild bundles |
| Testing | Vitest; real Git and a real MySQL server in tests (throwaway databases); headless Chrome for end-to-end |

## Commands

```bash
npm ci --ignore-scripts
npm run typecheck
npm test
```

Development mode with hot reload (three terminals). It uses the same `.env` as `npm start`. Run `npm run setup` first, then add `localhost:5173` to the allowed hosts in `.env`:

```ini
GITVAULT_ALLOWED_HOSTS=localhost:8080,127.0.0.1:8080,localhost:5173
```

```bash
npm run dev:server   # API on :8080 (applies migrations)
npm run dev:worker   # backups
npm run dev:web      # UI with hot reload on http://localhost:5173
```

| Script | Does |
|---|---|
| `npm run setup` | Creates `.env` from `.env.example`, the `data/` folder and the master key (never overwrites), and checks MySQL / creates the database |
| `npm start` | Starts the built web app and worker together (Ctrl+C stops both) |
| `npm run build` | Builds the UI, bundles server and worker into `dist/`, copies migrations |
| `npm run db:generate` | Generates a SQL migration after changing `packages/core/src/adapters/db/schema.ts` |
| `npm run test:e2e` | Browser end-to-end test (after `npm run build`) |

## Repository layout

```
apps/
  server/        Express API; serves the built UI            (web process)
  worker/        scheduler, run queue, backup execution       (worker process)
  web/           React UI
packages/
  core/          domain rules, sync engine, git / GitHub / MySQL adapters, services
  contracts/     zod schemas shared by the API and the UI
tests/e2e/       end-to-end test: real processes, real git, Chrome, fake GitHub API
scripts/         production build
docs/            design documents, one per phase; docs/guide/ has the user guides
```

## Tests

| Suite | What it exercises |
|---|---|
| Domain rules | Branch names, mappings, loop detection, sync decisions, schedules, run states |
| Git adapter and sync engine | Real `git` on local bare repositories: create, fast-forward, force-push, deleted branch, push races, chunked pushes, LFS detection, no `--force` ever |
| Database and services | Real MySQL: constraints, collation, atomic run claiming, retries, recovery, retention, job delete, data export, local sources |
| Configuration | `.env` loading, Laravel-style `DB_*` settings, defaults |
| Error classification | git and HTTP failures mapped to clear categories |
| HTTP API | Host/Origin/session checks, status codes, tokens never returned, delete vs archive, run search |
| Worker | Full loop: recover → heartbeat → claim → back up → graceful stop |
| **End to end** | Built web and worker processes, real git, real MySQL, headless Chrome: setup → token → job wizard → backup → fast-forward → **force-push leaves the backup untouched** → local folder + watcher → search → **delete leaves the backup untouched** → restore → logout. `E2E_COLOR_SCHEME=light` checks light mode |

```bash
npm test                              # needs MySQL running; uses throwaway databases
npm run build && npm run test:e2e     # needs Chrome and MySQL
```

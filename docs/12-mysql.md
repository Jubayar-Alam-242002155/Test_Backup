# 12 — MySQL as the database

**Status:** Done (2026-12-27). Replaces SQLite at the owner's request.

## 1. Decision

| | |
|---|---|
| Request | Use MySQL, configured like a Laravel `.env` (`DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`), with phpMyAdmin to look at the data. Existing SQLite data may be discarded. |
| Chosen | MySQL 8.0.16+ (MariaDB accepted as `DB_CONNECTION=mariadb`), driver `mysql2` (pure JS, bundled), Drizzle ORM `mysql-core`, drizzle-kit migrations. |
| Why the owner wants it | They already run MySQL + phpMyAdmin for Laravel work, so they know how to inspect, export and import the data. |

### Trade-offs, compared with SQLite (recorded so this can be revisited)

| | SQLite (before) | MySQL (now) |
|---|---|---|
| Install | nothing, one file | a running MySQL server is required |
| Inspecting data | sqlite3 CLI | phpMyAdmin, which the owner already uses |
| Native modules | better-sqlite3 (prebuilt) | none (mysql2 is pure JS), so the runtime image has only argon2 |
| Writes | one writer, synchronous | concurrent: serialized with a named lock (§3) |
| Pre-migration safety copy | automatic `VACUUM INTO` | not automatic: export in phpMyAdmin / `mysqldump` before updating |
| Settings backup download | `.sqlite` file | data-only `.sql` export, importable in phpMyAdmin |
| Tests | in-memory files | need a local MySQL server (throwaway `gitvault_test_*` databases) |

## 2. Configuration

```ini
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=gitvault
DB_USERNAME=root
DB_PASSWORD=
```

- The **web** process creates the database if it is missing (`CREATE DATABASE IF NOT EXISTS … utf8mb4 COLLATE utf8mb4_bin`) and applies migrations (decision A6). `npm run setup` does the same check up front and prints a readable error if MySQL is not reachable.
- The **worker** never creates or migrates anything. It waits (up to 2 minutes) for the database to exist and then for the schema to reach its version.
- `DB_DATABASE` must match `^[A-Za-z0-9_$]{1,64}$`. It is used as an identifier, so it is validated, never interpolated.
- Connection errors are translated into plain advice (MySQL not running, wrong password, missing privilege).

## 3. Schema notes: what changed from SQLite

| SQLite feature | MySQL replacement |
|---|---|
| `INTEGER` epoch-ms timestamps | `DATETIME(3)`, always UTC (pool `timezone: 'Z'`) |
| Case-sensitive text by default | every table `utf8mb4_bin`: `main` and `Main` are different branches (git refs are case-sensitive) |
| Partial unique index "one active run per job" | `VIRTUAL` generated column `active_job_id` (job id while queued/running, else NULL) + `UNIQUE` |
| Partial unique index "one running backup per source repo" | `VIRTUAL` generated column `running_source_id` + `UNIQUE` |
| Unique `location` (up to 4096 chars) | `STORED` `location_hash = SHA2(location, 256)` + `UNIQUE(provider, location_hash)` |
| `GLOB` / `length()` in CHECKs | `REGEXP_LIKE` / `LIKE` / `CHAR_LENGTH` |
| CHECK on the owner `id = 1` | MySQL forbids CHECKs on AUTO_INCREMENT columns: `owner.id` is a plain int PK with the CHECK |
| CHECK `runs_attempt_link` | dropped: MySQL forbids CHECKs on columns with `ON DELETE SET NULL`. The service enforces it |
| `RETURNING` | insert, then select by `insertId` |
| `ON CONFLICT DO UPDATE` | `ON DUPLICATE KEY UPDATE` |

### Transactions and write serialization

`Db.transaction(fn)` opens a MySQL transaction and takes `GET_LOCK('gitvault_write', 30)` for its duration. Every store call inside `fn`, however deep, joins the same transaction through `AsyncLocalStorage`, so stores keep one API (`db.q`). The lock makes check-then-write sequences (loop detection, branch conflicts, the scheduler) run one at a time, as they did with SQLite's single writer. Deadlocks and lock-wait timeouts are retried.

Claiming a run uses `SELECT … FOR UPDATE` and a conditional update, and the unique generated columns remain the last line of defence: two workers can never run the same job or the same source mirror at once.

## 4. Backups of GitVault's own data

- **Settings → GitVault database backup** (password re-entry) downloads a data-only `.sql` file. Sessions and login attempts are left out, and generated columns are recomputed on import. It contains encrypted tokens: keep it as private as the master key.
- **Restore:** create an empty database, start GitVault once so it creates the tables, stop it, then import the file (phpMyAdmin → Import, or `mysql gitvault < file.sql`). Use the same master key.
- **Before updating GitVault:** export the database (phpMyAdmin → Export, or `mysqldump gitvault > before-update.sql`). Migrations are not reversible.

## 5. Jobs: delete vs archive

- **Delete** (`DELETE /api/jobs/:id`) removes the job, its branch mappings and its run history for good. It is refused with `409 CONFLICT` (`reason: RUN_ACTIVE`) while a backup of the job is running. The destination repository is never touched. The source mirror becomes unused and housekeeping deletes it after 30 days.
- **Archive** (`POST /api/jobs/:id/archive`) keeps the old behaviour: the job is disabled and hidden, and its history is kept.

## 6. Testing

- `npm test` needs MySQL at `DB_HOST`/`DB_PORT` (default `root@127.0.0.1:3306`, empty password). Each test process creates `gitvault_test_<pid>_<random>`, migrates it once and truncates the tables before each test. A global setup/teardown drops every `gitvault_test_%` database.
- The E2E test uses `gitvault_e2e_<pid>` and drops it afterwards.
- New tests: InnoDB + `utf8mb4_bin` on every table, migrations idempotent, UTC millisecond round-trip, case-sensitive branch names, duplicate source location refused, delete cascades to runs and mappings only, `.sql` export re-imports cleanly and contains no plaintext tokens.

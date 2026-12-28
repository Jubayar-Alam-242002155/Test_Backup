# GitVault — Deployment & Operations (Phase 14)

Version 1.1 · 2026-12-27 (database: MySQL, see [12-mysql.md](12-mysql.md))

> **Not yet run with Docker.** Docker wasn't available on the machine where this was written, so `docker compose build/up` has not been executed. Everything inside the image *was* checked without Docker (build, tests, and the `dist/` layout started from an empty folder). The MySQL and phpMyAdmin services added on 2026-12-27 are untested too. Do check M10 in 08-testing.md the first time you run it.

## 1. What runs

```
browser ──http://127.0.0.1:8080──▶ web container ──┐             ┌── worker container ──▶ GitHub (HTTPS)
                                   (API + UI,       │   MySQL 8   │   (scheduler, backups,
                                    migrations)     └─ container ─┘    git mirrors in /data/mirrors)
```

| Container | Command | Volumes | Notes |
|---|---|---|---|
| `mysql` | `mysql:8.4` (utf8mb4_bin) | `gitvault-mysql` | Not published on the host. Password from `.env.docker` |
| `phpmyadmin` | `phpmyadmin:5`, only with `--profile tools` | none | `127.0.0.1:8081` |
| `web` | `node dist/server/main.mjs` | `gitvault-data:/data` | Only process that migrates the DB. Health check on `/api/health` |
| `worker` | `node dist/worker/main.mjs` | `gitvault-data:/data`, `gitvault-mirrors:/data/mirrors` | Waits for the schema; 60 s graceful stop so running backups can finish |

Both containers use the same image and run as the non-root `node` user with a read-only filesystem, no Linux capabilities, `no-new-privileges`, and `tini` as PID 1.

## 2. First install (on your PC)

Requires Docker Desktop (Windows/macOS) or Docker Engine + Compose v2 (Linux).

```bash
cd GitVault
mkdir -p secrets
head -c 32 /dev/urandom | base64 > secrets/master_key   # Windows: use Git Bash or WSL for this line
chmod 600 secrets/master_key
echo "DB_PASSWORD=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')" > .env.docker
docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps        # web should become "healthy" within ~20 s
```

Open **http://127.0.0.1:8080** and create the owner account. Then:

1. **Credentials → Add token.** Create the token on GitHub as the in-app help explains: *Contents: Read-only* for sources, *Contents: Read and write* for backup repos, *Metadata: Read-only* for both, with an expiry date.
2. On GitHub, create an **empty private repository** to receive the backup.
3. **Jobs → New backup job.** Pick source, destination, branches, schedule. The first backup starts immediately.

### The master key

`secrets/master_key` encrypts the stored GitHub tokens.
- **Back it up somewhere separate** (a password manager is ideal). If you lose it, your jobs and history survive, but you'll have to re-enter every token (Credentials → Replace token).
- Never commit it. `secrets/` is in `.gitignore` and `.dockerignore`.
- If the container logs say *Cannot read the master key file*, the file's owner UID doesn't match the container user (UID 1000). On Linux: `sudo chown 1000 secrets/master_key`.

## 3. Daily use and monitoring

- The **dashboard** answers "are my backups safe?" A red banner appears when the worker is down, a token expired or is expiring, or a job needs attention.
- **Needs attention** means a branch couldn't be fast-forwarded (force-push, deleted branch, or someone changed the backup). GitVault has left the backup untouched. Open the run to see what happened and what to do.
- Your backups are normal GitHub repos: **Job → Restore** shows the exact `git clone` commands.
- Logs: `docker compose --env-file .env.docker logs -f worker` (JSON lines; tokens are redacted).

Missed schedules (PC off or asleep) are caught up **once** when GitVault starts again, not once per missed slot.

## 4. Updating

```bash
docker compose --env-file .env.docker down              # waits up to 60 s for running backups
git pull                         # or copy the new source
docker compose --env-file .env.docker up -d --build
```

Export the database before updating (Settings → GitVault database backup, or phpMyAdmin → Export): migrations are applied automatically and are not reversible.

## 5. Backing up GitVault itself

Your **code** is in the backup repos. GitVault's own state (jobs, history, encrypted tokens) is in MySQL (the `gitvault-mysql` volume with Docker); the master key is a separate file.

- **Settings → GitVault database backup** downloads a data-only `.sql` export (asks for your password). phpMyAdmin → Export or `mysqldump` work too.
- Restore: create an empty database, start GitVault once so it creates the tables, stop it, import the file (phpMyAdmin → Import, or `mysql gitvault < gitvault-backup-….sql`), and start again with the **same** master key.

The mirrors volume doesn't need a backup: it's a cache, rebuilt by the next run.

## 6. Configuration

All settings are environment variables. The defaults in the image suit the compose file.

| Variable | Default (Docker image; without Docker see `.env.example`) | Meaning |
|---|---|---|
| `GITVAULT_ALLOWED_HOSTS` | `localhost:8080,127.0.0.1:8080` | Host names you type in the browser. **Change it with the port** |
| `GITVAULT_PORT` / `GITVAULT_BIND_HOST` | `8080` / `0.0.0.0` (inside the container) | The host side is published on `127.0.0.1` only |
| `GITVAULT_WORKER_CONCURRENCY` | `2` | Parallel backups (different source repos) |
| `GITVAULT_MIN_FREE_DISK_MB` | `1024` | A backup refuses to start below this |
| `GITVAULT_SESSION_IDLE_HOURS` | `12` | Idle session timeout (absolute: 7 days) |
| `GITVAULT_RUN_RETENTION_DAYS` / `GITVAULT_STEP_RETENTION_DAYS` | `180` / `30` | Initial values; change later in Settings |
| `GITVAULT_LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | compose: the `mysql` service | MySQL connection (Laravel-style names) |
| `GITVAULT_MIRRORS_DIR`, `GITVAULT_MASTER_KEY_FILE`, `GITVAULT_MIGRATIONS_DIR`, `GITVAULT_WEB_DIST`, `GITVAULT_ASKPASS_PATH` | set in the Dockerfile | Paths; change only for a non-Docker install |
| `GITVAULT_GIT_ALLOWED_PROTOCOLS` | `https` | Leave as is (tests use `file`). Jobs using your own git login always allow `file`, `https` and `ssh` |
| `GITVAULT_LOCAL_ROOTS` | the home folder | Comma-separated absolute folders that local sources may be in |

Changing the port, e.g. to 9090: set `ports: ["127.0.0.1:9090:8080"]` and `GITVAULT_ALLOWED_HOSTS: localhost:9090,127.0.0.1:9090`.

## 7. Later: VPS or NAS

The same image works unchanged. Differences:
- Put an **HTTPS reverse proxy** in front (Caddy, Traefik, nginx) and keep the container port private to it.
- Add the public host name to `GITVAULT_ALLOWED_HOSTS`.
- Known v1 limitation: no `trust proxy` setting yet. Behind a proxy, every login attempt seems to come from the proxy's IP, so the lockout is shared, and the session cookie isn't marked `Secure` (it's still `HttpOnly` + `SameSite=Strict`). Add a `GITVAULT_TRUST_PROXY` setting before exposing GitVault to the internet.
- Use a managed or separate MySQL if you like: point `DB_HOST`/`DB_PORT` at it and give the user rights on one database only.

## 8. Without Docker (Node.js)

This is the tested way to run GitVault, and the only one where backups from local folders work.

```bash
npm ci --ignore-scripts
npm run setup        # .env from .env.example, data/ folder, data/master_key, checks MySQL and creates the database
npm run build
npm start            # web + worker in one terminal; Ctrl+C stops both
```

- To start GitVault with the PC (Linux, macOS, Windows through WSL2), see [Start GitVault when the PC turns on](guide/autostart.md).
- Settings are in `.env` (every variable is explained in `.env.example`). Real environment variables override it, and `GITVAULT_ENV_FILE` selects another file.
- Relative paths are relative to the GitVault folder; `~/` is the home folder.
- `GITVAULT_ALLOWED_HOSTS` defaults to `localhost:<port>,127.0.0.1:<port>`, so changing `GITVAULT_PORT` is enough.
- MySQL 8.0.16+ must be running (`DB_*` in `.env`, Laravel style). The web process creates the database and tables on first start.
- The defaults in code suit this setup (`127.0.0.1`, `./data/…`, `root@127.0.0.1:3306/gitvault`). The Docker image sets its own values in the `Dockerfile`.

**Local sources** (backing up a clone on this PC with your own git login) need this setup. Start GitVault as your user, from a shell that has your SSH agent or credential helper. Docker containers don't have your folders or git login. See [11-local-sources.md](11-local-sources.md) §5.

**Development** with hot reload: add `localhost:5173` to `GITVAULT_ALLOWED_HOSTS` in `.env`, then run `npm run dev:server`, `npm run dev:worker` and `npm run dev:web` in three terminals. They read the same `.env`.

Checks: `npm run typecheck && npm test && npm run build && npm run test:e2e` (tests need MySQL; they create and drop throwaway databases).
Schema change: edit `packages/core/src/adapters/db/schema.ts`, then `npm run db:generate`, then commit the new SQL in `packages/core/drizzle/`.

## 9. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Browser shows `{"error":{"code":"BAD_HOST"…}}` | The address you typed isn't in `GITVAULT_ALLOWED_HOSTS` |
| Dashboard: "worker is offline" | `docker compose --env-file .env.docker ps` / `logs worker`. The worker waits for web's migrations at startup |
| Credential add → "organization approval required" | An org owner must approve the fine-grained token (GitHub → org settings → Personal access tokens) |
| Repo of another user not listed for a fine-grained token | Fine-grained tokens may not cover collaborator repos; use a classic token with `repo` scope |
| Run *Failed: not enough disk space* | Free space, or lower `GITVAULT_MIN_FREE_DISK_MB` |
| Job *Succeeded (warnings)*: LFS / submodules | Large LFS files and submodule contents aren't in the backup. That's by design, and GitVault always flags it |
| *Needs attention* after someone force-pushed | Expected. Read the run's explanation. To keep both histories, map the branch to a new destination branch name |
| Start fails: "MySQL is not reachable at 127.0.0.1:3306" | Start MySQL (`sudo systemctl start mysql`, or start it in XAMPP/Laragon), check `DB_HOST`/`DB_PORT`, then `npm run setup` |
| Start fails: "MySQL refused the login" | Wrong `DB_USERNAME`/`DB_PASSWORD` in `.env` |
| Start fails: database "gitvault" does not exist | The MySQL user may not create databases: create `gitvault` in phpMyAdmin (collation `utf8mb4_bin`) or grant CREATE |
| "MySQL … is too old" | GitVault needs MySQL 8.0.16+ (CHECK constraints) or MariaDB 10.5+ |
| "The database … already has tables … but GitVault was never set up in it" | An earlier first start stopped halfway (MySQL can't undo `CREATE TABLE`). If the database is only for GitVault, drop it (phpMyAdmin → Operations → Drop the database) and start again; otherwise set `DB_DATABASE` to a new name. GitVault never drops tables by itself |

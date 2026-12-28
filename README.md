# GitVault

**A self-hosted, single-user tool that backs up selected branches of GitHub repositories, with their complete Git history, into repositories you control.**

GitVault runs in Docker on your own PC, and you use it in the browser at `http://127.0.0.1:8080`. It mirrors the branches you choose on a schedule. It only ever adds commits to your backups: it never force-pushes, rewrites or deletes anything there. When something unexpected happens upstream, such as a force-push or a deleted branch, it stops, leaves your backup untouched and asks you what to do.

![Dashboard](docs/screenshots/dashboard.png)

---

## Contents

- [Why GitVault](#why-gitvault)
- [Features](#features)
- [How it works](#how-it-works)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [Creating your first backup](#creating-your-first-backup)
- [How GitVault uses your GitHub credentials](#how-gitvault-uses-your-github-credentials)
- [Restoring from a backup](#restoring-from-a-backup)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Development](#development)
- [Testing](#testing)
- [Security](#security)
- [Limitations](#limitations)
- [Project status](#project-status)
- [Documentation](#documentation)

---

## Why GitVault

Developers often work in repositories they don't own: an employer's organization, a client's account, a friend's project. Access can disappear overnight, branches get force-pushed, and history gets rewritten. GitVault keeps an independent copy of the branches you care about, **as real Git history**, in a repository you control:

- the backup is a normal GitHub repository you can `git clone`, `git log` and `git pull`, not a ZIP archive;
- it contains the whole branch, including your teammates' commits;
- it never destroys history: an unexpected upstream change stops the job instead of overwriting your backup.

It also works the other way round: you can push your own repository into one where you're only a collaborator. In that case GitVault writes only to `gitvault/<branch>` branches and never touches anyone else's.

> Use GitVault only for repositories you're authorized to copy. Each job records who authorized it.

## Features

| | |
|---|---|
| **Back up from your own clone** | Point GitVault at a folder on your PC. It uses your existing git login (SSH key or saved credentials), so no token is needed. It backs up the server's branches (`origin/*`, fetched first) or your local branches, into any git URL you can push to |
| **Backup on new commits** | Watched folders are checked every minute. When a selected branch moves (you commit, pull or fetch), a backup starts automatically |
| **Git-native backups** | Branch history copied with the real `git` CLI. Destinations are ordinary GitHub repositories |
| **Fast-forward only** | Branches are only ever created or fast-forwarded. A force-push, deleted branch or modified backup marks the job *Needs attention* and changes nothing |
| **Either direction** | Back up any repo you can read into one you can write to. Shared destinations are limited to `gitvault/<branch>` |
| **Branch selection and mapping** | Pick branches from a live list and rename them in the destination if you like |
| **Schedules** | Every N hours, once a day at a set time, or cron. Runs missed while your PC was off are caught up once at startup |
| **Retries and recovery** | Temporary failures retry after 1, 5 and 15 minutes. GitHub rate limits are respected. Runs interrupted by a crash or shutdown are detected and retried |
| **Verification** | After every push, the destination branch is read back from GitHub and compared with the expected commit |
| **Monitoring** | Overview with charts (backups per day by outcome, commits backed up per day), the next scheduled backups, running/queued/paused/archived counts, success rate, system health, recent activity and what needs attention; a statistics section on every repository page (runs, success rate, commits, average duration, 30-day charts); full run history with a live log per run; an activity monitor with the worker's status, running backups and the audit log; banners for an offline worker, expiring tokens or jobs needing attention |
| **Plain-language explanations** | Every problem comes with what happened and what to do next |
| **Restore help** | Copy-paste `git clone` commands for each backed-up branch, with the commit to check |
| **LFS and submodule detection** | Detected and flagged. A backup with them is never reported as complete |
| **Loop protection** | A job set that would sync A→B→A is refused |
| **Secure credentials** | GitHub tokens encrypted with AES-256-GCM, validated before saving, never shown again, logged or put on a command line |
| **Audit log** | Logins, credential changes, job changes and backup downloads are recorded |
| **Manage and search** | Edit or delete any job from the list or its page (deleting never touches the backup repository). Search jobs by name, source or destination and filter by health; search run history by job name, error or `#run` |
| **MySQL, Laravel-style** | Data lives in MySQL, configured with `DB_*` in `.env` like a Laravel app; browse it in phpMyAdmin. The database and tables are created automatically |
| **Interface** | A frosted-glass developer-tool design with animated page changes and sliding active tabs, in light and dark mode (follows your OS, or choose in Preferences). Keyboard and screen-reader friendly, works on phones, long paths truncate with copy buttons |

## How it works

```
 GitHub (source)              GitVault worker                          GitHub (destination)
 ┌────────────┐   fetch     ┌──────────────────────┐   push (no +, no --force)   ┌────────────┐
 │ acme/api   │ ──────────▶ │ local bare mirror    │ ─────────────────────────▶ │ me/backup  │
 │  main      │             │ decide per branch:   │                            │  main      │
 │  develop   │             │  create / ff / stop  │ ◀── ls-remote (verify) ─── │  develop   │
 └────────────┘             └──────────────────────┘                            └────────────┘
```

For each selected branch, on every run:

| Destination state | Action |
|---|---|
| Branch doesn't exist yet | **Create** it with the full history |
| Same commit as the source | **Nothing to do** |
| Behind the source (source is a descendant) | **Fast-forward** |
| Source history was rewritten (force-push) | **Stop: Needs attention.** Backup unchanged |
| Source branch was deleted | **Stop: Needs attention.** Backup kept |
| Destination has commits the source doesn't | **Stop: Needs attention.** Nothing overwritten |

History is protected in three independent layers: the decision rules above; every push is sent without `+` or `--force`, so GitHub itself rejects anything that isn't a fast-forward; and a race with another pusher is reported as a conflict, never overwritten.

## Screenshots

| Choose branches | Schedule and confirm |
|---|---|
| ![Branch selection](docs/screenshots/wizard-branches.png) | ![Schedule](docs/screenshots/wizard-schedule.png) |

| Dark mode | On a phone |
|---|---|
| ![Overview in dark mode](docs/screenshots/dashboard-dark.png) | ![Repositories on a phone](docs/screenshots/mobile.png) |

| Source was force-pushed: the job stops | What happened and what to do |
|---|---|
| ![Needs attention](docs/screenshots/job-needs-attention.png) | ![Run detail](docs/screenshots/run-detail.png) |

## Getting started

There are two ways to run GitVault. Both give you the same web app at **http://127.0.0.1:8080**.

| | Option A: Node.js (recommended on a PC) | Option B: Docker |
|---|---|---|
| You need | Node.js 24+, git, MySQL 8 (phpMyAdmin optional) | Docker with Compose v2 (MySQL comes with it) |
| Back up from **folders on your PC** with your own git login | ✅ | ❌ (the container can't see your folders or git login) |
| Back up GitHub → GitHub with tokens | ✅ | ✅ |
| Settings | `.env` file | `compose.yaml` |

### Option A: run locally with Node.js (step by step)

Follow the steps in order. Each step ends with a check, so you know it worked before moving on.

#### Step 1. Install the tools you need

| Tool | Version | Check it with |
|---|---|---|
| Node.js | 24 or newer | `node -v` → `v24.x.x` |
| npm | comes with Node.js | `npm -v` |
| git | any recent version | `git --version` |
| MySQL | 8.0.16 or newer (or MariaDB 10.5+) | `mysql --version` |
| phpMyAdmin | optional, to look at the data | open http://localhost/phpmyadmin |

**Node.js:** the easiest way is [nvm](https://github.com/nvm-sh/nvm):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
# close and reopen the terminal, then:
nvm install 24
node -v        # should print v24.x.x
```

On Windows, install Node.js 24 from [nodejs.org](https://nodejs.org) instead.

**MySQL:** if you use Laravel you already have it (XAMPP, Laragon, WAMP or MAMP all work). Otherwise, on Ubuntu/Debian:

```bash
sudo apt update
sudo apt install mysql-server            # the database server
sudo apt install phpmyadmin              # optional: web UI for the database
sudo systemctl start mysql               # start MySQL now
sudo systemctl enable mysql              # and on every boot
```

✅ **Check:** `mysql -u root -p -h 127.0.0.1 -e "SELECT VERSION();"` prints a version of 8.0.16 or higher. If root has no password, leave out `-p`. With XAMPP/Laragon, start MySQL from their control panel first.

> On a fresh Ubuntu install, `root` may only log in with `sudo mysql` (no password over TCP). If GitVault later says *"MySQL refused the login"*, give root a password once:
> ```bash
> sudo mysql -e "ALTER USER 'root'@'localhost' IDENTIFIED WITH caching_sha2_password BY 'your-password'; FLUSH PRIVILEGES;"
> ```
> and put that password in `DB_PASSWORD` in step 5.

#### Step 2. Download the code

```bash
git clone https://github.com/jawadhossainmahi/GitVault.git
cd GitVault
```

✅ **Check:** `ls` shows `package.json`, `apps/`, `packages/` and `.env.example`.

#### Step 3. Install the dependencies

```bash
npm ci --ignore-scripts
```

`npm ci` installs the exact versions from `package-lock.json`, and `--ignore-scripts` stops packages from running install scripts (a supply-chain safety measure).

✅ **Check:** it ends with `added … packages` and no errors.

#### Step 4. Run the setup script

```bash
npm run setup
```

It never overwrites files that already exist, so it is safe to run again. It:
1. copies [`.env.example`](.env.example) to `.env`, your own settings file (git-ignored, never committed);
2. creates the `data/` folder;
3. creates `data/master_key`, the key that encrypts saved GitHub tokens;
4. connects to MySQL and creates the `gitvault` database.

✅ **Check:** you see `✓ MySQL reachable at 127.0.0.1:3306; database "gitvault" is ready`.
If you see `✗ Could not connect to MySQL` instead, do step 5 and then run `npm run setup` again.

> **Back up `data/master_key`** somewhere safe, such as a password manager. Without it, saved tokens can't be decrypted.

#### Step 5. Check your settings in `.env`

Open `.env` in your editor. The database part works like a Laravel `.env`:

```ini
GITVAULT_PORT=8080                  # web UI port; change it if 8080 is taken

DB_CONNECTION=mysql                 # mysql (or mariadb)
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=gitvault                # created automatically
DB_USERNAME=root
DB_PASSWORD=                        # your MySQL password (empty on a fresh XAMPP/Laragon)

GITVAULT_MIRRORS_DIR=./data/mirrors # working copies of your repos (needs disk space)
```

If MySQL uses a password, fill in `DB_PASSWORD`. If 8080 is taken, change `GITVAULT_PORT`.

✅ **Check:** if you changed anything under `DB_*`, run `npm run setup` again; it must show the `✓ MySQL reachable` line.

#### Step 6. Build the app

```bash
npm run build
```

This builds the web UI and bundles the server and worker into `dist/`. Run it again after every update (`git pull`).

✅ **Check:** the last line is `built dist/server, dist/worker, dist/bin/git-askpass, dist/drizzle, dist/web`.

#### Step 7. Start GitVault

```bash
npm start
```

This starts two processes in one terminal: the **web app** (the UI and API) and the **worker** (it runs the backups). Keep this terminal open while you use GitVault.

✅ **Check:** after a few seconds GitVault prints where it is running:

```
  ✓ GitVault is running (v0.1.0)

  Open:   http://localhost:8080
          http://127.0.0.1:8080
  Port:   8080   (listening on 127.0.0.1, this computer only)
  Worker: online

  Press Ctrl+C to stop.
```

In another terminal, `curl http://127.0.0.1:8080/api/health` returns `"status":"ok"` and `"healthy":true`.

#### Step 8. Open it in your browser

Go to **http://127.0.0.1:8080** (or your port) and **create the owner account**: a username and a password of at least 12 characters. You are the only user.

✅ **Check:** you land on the **Overview** and the bottom of the sidebar shows **Worker online**.

Now follow [Creating your first backup](#creating-your-first-backup).

#### Step 9. Stop it, and start it again later

- **Stop:** press **Ctrl+C** in the terminal running `npm start`. A running backup gets up to 50 seconds to finish.
- **Start again later:** make sure MySQL is running, then:
  ```bash
  cd GitVault
  npm start
  ```
  You don't need `setup` or `build` again unless you updated the code.

#### Updating to a new version

```bash
cd GitVault
# 1. Back up the database first: Security → Export GitVault's database, or phpMyAdmin → Export
git pull
npm ci --ignore-scripts
npm run build
npm start        # database upgrades are applied automatically
```

#### If something goes wrong

| What you see | What to do |
|---|---|
| `MySQL is not reachable at 127.0.0.1:3306` | MySQL isn't running: `sudo systemctl start mysql`, or start it in XAMPP/Laragon. Check `DB_HOST`/`DB_PORT` |
| `MySQL refused the login root@127.0.0.1` | Wrong `DB_USERNAME`/`DB_PASSWORD` in `.env` (see the note in step 1) |
| `The MySQL database "gitvault" does not exist` | That MySQL user can't create databases: create `gitvault` in phpMyAdmin (collation `utf8mb4_bin`) |
| `Cannot find module …/dist/server/main.mjs`, or the page is empty / 404 | You skipped step 6: run `npm run build` |
| `EADDRINUSE` / port already in use | Change `GITVAULT_PORT` in `.env`, then open the new port |
| Browser shows `BAD_HOST` | Open exactly `http://127.0.0.1:<port>` or `http://localhost:<port>` |
| Top bar says **Worker offline** | Look at the `npm start` terminal for errors from `gitvault-worker` and restart it |
| `node: command not found` | Node isn't installed or isn't on your PATH: reopen the terminal, or run `nvm use 24` |

More help: [docs/10-deployment.md](docs/10-deployment.md) §9.

### Option B: run with Docker

```bash
git clone https://github.com/jawadhossainmahi/GitVault.git
cd GitVault

# 1. Create the master key that encrypts your GitHub tokens
mkdir -p secrets
head -c 32 /dev/urandom | base64 > secrets/master_key
chmod 600 secrets/master_key

# 2. Choose a password for the bundled MySQL database (any random string)
echo "DB_PASSWORD=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')" > .env.docker

# 3. Build and start (MySQL + web + worker)
docker compose --env-file .env.docker up -d --build
docker compose ps          # "web" becomes healthy within ~20 seconds
```

Open **http://127.0.0.1:8080** and create your owner account. Back up `secrets/master_key` separately. To browse the data, start phpMyAdmin too: `docker compose --env-file .env.docker --profile tools up -d`, then open http://127.0.0.1:8081. The Docker setup has not been tested yet.

In Docker, settings are in `compose.yaml`, not `.env`. To change the port, for example to 9090, set `ports: ["127.0.0.1:9090:8080"]` and `GITVAULT_ALLOWED_HOSTS: localhost:9090,127.0.0.1:9090`.

Updating later:

```bash
docker compose down        # waits up to 60 s for running backups to finish
git pull
docker compose up -d --build
```

> The Docker setup hasn't been tested on real Docker yet (see [Project status](#project-status)). Option A is the tested path.

## Creating your first backup

### The quick way: from a clone on your PC (no token)

Run GitVault with Node.js ([Option A](#option-a-run-with-nodejs)) as your own user, so it can use your git login. Then:

1. Create an empty **private** repository for the backup. Use the URL that matches how your git logs in: `git@github.com:you/app-backup.git` for SSH keys, `https://github.com/you/app-backup.git` for saved HTTPS credentials or a credential manager.
2. **Jobs → New backup job → A folder on this computer**: enter the clone's path and press **Check**.
   - Keep *The server's branches* and *fetch first* so teammates' commits are included.
   - Keep *Back up automatically* to back up within a minute of new commits.
3. **Destination → A git URL**: paste the backup URL, press **Check**, and say whether the repository is yours.
4. Choose branches, a schedule (the safety net) and who authorized the backup.

Details and trade-offs are in [docs/11-local-sources.md](docs/11-local-sources.md).

### With GitHub tokens (works in Docker, no clone needed)

1. **Create a GitHub token.** GitHub → Settings → Developer settings → Personal access tokens → *Fine-grained tokens*:
   - for the **source** repositories: *Contents: Read-only*, *Metadata: Read-only*;
   - for the **backup** repositories: *Contents: Read and write*, *Metadata: Read-only*;
   - set an expiry date; organizations may need to approve the token.
   One token can do both if it has both sets of access. For repositories of another user where you're a collaborator, a classic token with the `repo` scope may be needed.
2. **Create an empty private repository** on GitHub to receive the backup.
3. In GitVault: **Credentials → Add token**. It's checked with GitHub before being saved.
4. **Jobs → New backup job**: choose the source repository, the destination, the branches and a schedule, and say who authorized the backup. The draft is validated by the server as you go. The first backup starts right away.

## How GitVault uses your GitHub credentials

A repository URL only says *where* a repository is. To read a private repository or push a backup,
GitHub also needs to know *who you are*, and that account needs access to the repository. GitVault
never asks for your GitHub password. It gets access in one of two ways, chosen per backup job:

| | Your computer's git login | A GitHub token saved in GitVault |
|---|---|---|
| Used for | A folder on this computer as the source, any git URL as the destination | GitHub repositories picked from the list |
| What GitVault stores | Nothing: no password, key or token | The token, encrypted |
| Where the secret lives | Your SSH key or your git credential manager, as today | GitVault's database, encrypted with the key in `data/master_key` |
| Works in Docker | No (the container can't see your login) | Yes |

### 1. Your computer's git login (no token)

GitVault runs the real `git` program **as your user**, the same way you do in a terminal. It uses
your home folder, your global git settings and your credential helper, and it passes on the
variables SSH needs (such as `SSH_AUTH_SOCK`). Your keys and passwords stay where they are.
GitVault never reads, copies or stores them.

So your computer must **already be logged in to GitHub with git**, with an account that can read the
source and write to the backup repository. Set up one of these once:

- **SSH key** (use `git@github.com:you/repo.git` URLs):
  ```bash
  ssh-keygen -t ed25519 -C "my PC"          # skip if you already have a key
  cat ~/.ssh/id_ed25519.pub                 # copy this into GitHub → Settings → SSH and GPG keys
  ssh -T git@github.com                     # should greet you by your GitHub username
  ```
  If the key has a passphrase, load it into the SSH agent (`ssh-add`) before starting GitVault.
- **HTTPS with a credential manager** (use `https://github.com/you/repo.git` URLs): install the
  [GitHub CLI](https://cli.github.com/) and run `gh auth login`, then `gh auth setup-git`. Or use
  [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager).

**Check it before creating the job.** This must work in your terminal **without asking for anything**:

```bash
git ls-remote git@github.com:you/app-backup.git     # or the https:// URL you will use
```

Things to know:

- GitVault turns password prompts off (`GIT_TERMINAL_PROMPT=0`): a backup can't stop and wait for
  you to type. If git would ask for a password or passphrase, the backup fails with an
  authentication error instead. Fix the login, then press **Run now**.
- Start GitVault (`npm start`) from your own desktop session. A system service or cron job may not
  see your SSH agent or credential manager.
- The **Check** buttons in the wizard run exactly this test for the folder and the destination URL.

### 2. A GitHub token saved in GitVault

1. Create a fine-grained token on GitHub (see [With GitHub tokens](#with-github-tokens-works-in-docker-no-clone-needed)) and paste it on the **GitHub accounts** page.
2. GitVault asks GitHub who the token belongs to and what it can access. **If GitHub rejects it, nothing is saved.**
3. The token is encrypted with **AES-256-GCM** before it reaches the database. The key is the
   `data/master_key` file, not the database, so a database export alone can't reveal a token.
   Each encrypted token is tied to its own row and can't be copied onto another.
4. The token is **never sent back to the browser**. The UI only shows its label, its GitHub user
   and its last 4 characters.
5. During a backup, git gets the token through a small helper program (git's *askpass*) via
   environment variables. The token is never put in a URL, on a command line or in a log, and only
   HTTPS is allowed in this mode.
6. Adding, replacing and deleting tokens is recorded in the audit log (**Activity monitor**).
   Replacing a token with one from a different GitHub user needs your confirmation.
7. Keep `data/master_key` safe and back it up. Without it, saved tokens can't be decrypted and
   you would need to add them again.

## Restoring from a backup

Your backup is a normal GitHub repository, so you restore it with plain Git. **Job → Restore** shows the exact commands for each branch:

```bash
git clone --branch main https://github.com/you/api-backup.git api-backup-main
cd api-backup-main
git log -1 --format=%H     # compare with the commit shown in GitVault
```

GitVault's own data (jobs, history, encrypted tokens) can be downloaded from **Security → Export GitVault's database** as a `.sql` file. To restore it, start GitVault once on an empty database so it creates the tables, stop it, and import the file in phpMyAdmin (**Import** tab). You also need the same master key. phpMyAdmin's **Export** tab or `mysqldump gitvault` work as well.

## Configuration

- **Option A (Node.js):** settings live in **`.env`** in the GitVault folder, read automatically at startup. Every setting is explained in [`.env.example`](.env.example). Real environment variables override `.env`. To use a different file, set `GITVAULT_ENV_FILE=/path/to/file`.
- **Option B (Docker):** settings live in `compose.yaml` (`environment:`). The Docker image doesn't read `.env`.

| Variable | Default | Purpose |
|---|---|---|
| `GITVAULT_PORT` | `8080` | Port of the web UI |
| `GITVAULT_BIND_HOST` | `127.0.0.1` | Keep it: only this computer can open GitVault |
| `GITVAULT_ALLOWED_HOSTS` | `localhost:<port>,127.0.0.1:<port>` | Host names you type in the browser. Set it only for extra names, such as a LAN name |
| `DB_CONNECTION` | `mysql` | `mysql` or `mariadb` |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | Where MySQL runs |
| `DB_DATABASE` | `gitvault` | Database name, created automatically (letters, digits, `_`) |
| `DB_USERNAME` / `DB_PASSWORD` | `root` / empty | MySQL login. It needs the CREATE privilege for the first start, or create the database yourself in phpMyAdmin |
| `GITVAULT_MIRRORS_DIR` | `./data/mirrors` | Working copies of the repositories being backed up |
| `GITVAULT_MASTER_KEY_FILE` | `./data/master_key` | Key that encrypts saved tokens (`npm run setup` creates it) |
| `GITVAULT_LOCAL_ROOTS` | your home folder | Comma-separated folders that local sources may be in |
| `GITVAULT_WORKER_CONCURRENCY` | `2` | Backups that may run at the same time |
| `GITVAULT_MIN_FREE_DISK_MB` | `1024` | A backup won't start below this much free disk space |
| `GITVAULT_SESSION_IDLE_HOURS` | `12` | Log out after this much inactivity (absolute limit: 7 days) |
| `GITVAULT_RUN_RETENTION_DAYS` | `180` | How long run history is kept (the latest success per job is always kept) |
| `GITVAULT_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |

Relative paths are relative to the GitVault folder, and `~/` means your home folder. Restoring GitVault's own database, the VPS setup and troubleshooting are in [docs/10-deployment.md](docs/10-deployment.md).

## Architecture

```mermaid
flowchart LR
  B[Browser] -- "HTTP, 127.0.0.1 only" --> W
  subgraph Docker
    W["web<br/>Express API + React UI<br/>runs migrations"]
    K["worker<br/>scheduler, run queue,<br/>sync engine"]
    D[("MySQL 8<br/>gitvault database")]
    M[("bare mirrors<br/>/data/mirrors")]
    W <--> D
    K <--> D
    K <--> M
  end
  K -- "git over HTTPS + REST API" --> G[(GitHub)]
  W -- "REST API (discovery, token checks)" --> G
```

- **Two processes, one image.** The web process serves the UI and the API; the worker runs backups. A long backup can never slow down the UI, and the UI can restart without interrupting a backup.
- **The database is the only link between them.** Runs are queued in MySQL and claimed atomically (`SELECT … FOR UPDATE`). Unique indexes guarantee one active run per job and one running backup per source repository.
- **Ports and adapters.** Business rules and the sync engine live in `packages/core` and talk to git, GitHub, the clock and the disk through small interfaces, so they can be tested against real local Git repositories.
- **One mirror per source repository**, keyed by GitHub's repository ID, so a rename or transfer doesn't create a duplicate.

The design is documented phase by phase in [`docs/`](#documentation).

## Tech stack

| Layer | Choice |
|---|---|
| Language | TypeScript (strict) on Node.js 24 |
| API | Express 5, zod validation, helmet |
| UI | React 19, Vite, Tailwind CSS 4, TanStack Query, React Router, react-hook-form |
| Git | The real `git` CLI, run with `spawn` (argument arrays, no shell); credentials via askpass |
| Database | MySQL 8 / MariaDB (mysql2) with Drizzle ORM and SQL migrations; see [docs/12-mysql.md](docs/12-mysql.md) |
| Security | AES-256-GCM, Argon2id, HttpOnly SameSite=Strict sessions |
| Packaging | One Docker image; web and worker via Docker Compose; esbuild bundles |
| Testing | Vitest; real Git and a real MySQL server in tests (throwaway databases); headless Chrome for end-to-end |

## Development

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

### Repository layout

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
docs/            requirements, architecture, design, testing, security, deployment
```

## Testing

| Suite | Count | What it exercises |
|---|---|---|
| Domain rules | 65 | Branch names, mappings, loop detection, sync decisions, schedules, run states |
| Git adapter and sync engine | 40 | Real `git` on local bare repositories: create, fast-forward, force-push, deleted branch, push races, chunked pushes, LFS detection, no `--force` ever |
| Database and services | 53 | Real MySQL: constraints, collation, atomic run claiming, retries, recovery, retention, job delete, data export, local sources |
| Configuration | 7 | `.env` loading, Laravel-style `DB_*` settings, defaults |
| Error classification | 21 | git and HTTP failures mapped to clear categories |
| HTTP API | 25 | Host/Origin/session checks, status codes, tokens never returned, delete vs archive, run search |
| Worker | 1 | Full loop: recover → heartbeat → claim → back up → graceful stop |
| **End to end** | 13 steps | Built web and worker processes, real git, real MySQL, headless Chrome: setup → token → job wizard → backup → fast-forward → **force-push leaves the backup untouched** → local folder + watcher → search → **delete leaves the backup untouched** → restore → logout. `E2E_COLOR_SCHEME=light` checks light mode |

```bash
npm test                              # 212 tests (needs MySQL running; uses throwaway databases)
npm run build && npm run test:e2e     # needs Chrome and MySQL
```

## Security

GitVault holds tokens with access to source code, so security was part of the design from the start. It was audited in [docs/09-security-audit.md](docs/09-security-audit.md).

- **Tokens**: AES-256-GCM encrypted at rest with a separate master key file; validated with GitHub before saving; never returned by the API, written to logs, put in URLs or on command lines (git receives them through an askpass helper). See [How GitVault uses your GitHub credentials](#how-gitvault-uses-your-github-credentials).
- **No ids in addresses**: links use an encrypted code (`/jobs/Xk3…`, 22 characters, derived from the master key) instead of database numbers; edited or guessed codes are rejected. This hides how many jobs and runs exist; access itself is still protected by the login.
- **Login**: Argon2id password hashing; lockout after 5 failed attempts for 15 minutes; only a hash of the session token is stored; HttpOnly, SameSite=Strict cookie.
- **Browser protections**: Host allow-list against DNS rebinding, Origin checks against CSRF, JSON-only API, strict Content Security Policy, no-store caching.
- **Git safety**: no shell; hooks and user git config disabled; HTTPS only; timeouts on every git command.
- **Container**: non-root user, read-only filesystem, all Linux capabilities dropped, published on `127.0.0.1` only.
- **Supply chain**: few dependencies, exact versions, lockfile, npm install scripts disabled; the runtime image contains only two native modules besides the bundled app.

Found a security problem? Please open a private security advisory on this repository instead of a public issue.

## Limitations

- **GitHub only** for now. The sync engine is generic Git, so other providers can be added.
- **Git LFS objects and submodule contents are not copied.** They're detected and flagged instead.
- **Single user**, by design.
- **One-way per job.** Syncing both directions needs two jobs. Loops are refused.
- **Diverged branches are never merged or archived automatically.** You decide, for example by mapping the branch to a new destination name.
- Running behind an HTTPS reverse proxy on a server needs a `trust proxy` option that isn't implemented yet. See [docs/10-deployment.md](docs/10-deployment.md#7-later-vps-or-nas).

## Project status

**v0.1.0.** All features are implemented and covered by automated tests, including an end-to-end browser test. Still to do before daily use: the Docker setup hasn't been run yet, and checks against real GitHub accounts are still open ([checklist](docs/08-testing.md#5-manual-checks-that-need-a-real-github-account)). Progress and decisions are tracked in [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

## Documentation

| # | Document | Contents |
|---|---|---|
| 01 | [Software requirements](docs/01-srs.md) | Problem, stakeholders, functional and non-functional requirements |
| 02 | [Technology evaluation](docs/02-technology-evaluation.md) | Alternatives considered and why this stack |
| 03 | [High-level architecture](docs/03-high-level-architecture.md) | Processes, data flow, key decisions |
| 04 | [Module design](docs/04-module-design.md) | Modules, ports and adapters, sync algorithm |
| 05 | [Database design](docs/05-database-design.md) | Schema, constraints, retention (originally SQLite; MySQL changes in 12) |
| 06 | [API contract](docs/06-api-contract.md) | Endpoints, errors, security rules |
| 07 | [Sync engine prototype](docs/07-sync-engine-prototype.md) | Engine validation with real Git |
| 08 | [Integration and testing](docs/08-testing.md) | Test levels, E2E scenario, manual checklist |
| 09 | [Security audit](docs/09-security-audit.md) | Threat model, controls, findings, accepted risks |
| 10 | [Deployment and operations](docs/10-deployment.md) | Install, update, backup, configuration, troubleshooting |
| 11 | [Local sources](docs/11-local-sources.md) | Backing up clones on your PC with your own git login |
| 12 | [MySQL](docs/12-mysql.md) | Why MySQL, schema differences from SQLite, backups, delete vs archive |

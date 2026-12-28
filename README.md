# GitVault

**A self-hosted, single-user tool that backs up selected branches of GitHub repositories, with their complete Git history, into repositories you control.**

GitVault runs on your own PC (Linux, macOS, or Windows through WSL2), can start with it, and you use it in the browser at `http://127.0.0.1:8080`. It mirrors the branches you choose on a schedule. It only ever adds commits to your backups: it never force-pushes, rewrites or deletes anything there. When something unexpected happens upstream, such as a force-push or a deleted branch, it stops, leaves your backup untouched and asks you what to do.

![Dashboard](docs/screenshots/dashboard.png)

---

## Contents

- [Why GitVault](#why-gitvault)
- [Features](#features)
- [How it works](#how-it-works)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
  - [Option A: Node.js, step by step](#option-a-nodejs-step-by-step)
  - [Start GitVault when the PC turns on](#step-7-start-gitvault-when-the-pc-turns-on)
  - [Updating](#updating-to-a-new-version)
  - [If something goes wrong](#if-something-goes-wrong)
  - [Option B: Docker](#option-b-docker)
- [Creating your first backup](#creating-your-first-backup)
- [How GitVault uses your GitHub credentials](#how-gitvault-uses-your-github-credentials)
- [Restoring from a backup](#restoring-from-a-backup)
- [Opening GitVault on your phone](#opening-gitvault-on-your-phone)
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
| **Monitoring** | Overview with panels you can rearrange (drag a panel by its handle or title, or use the arrow keys; panels share a row and wrap to fit the window; the layout is saved in your browser and can be reset) and charts (backups per day by outcome, commits backed up per day), the next scheduled backups, running/queued/paused/archived counts, success rate, system health, recent activity and what needs attention; a statistics section on every repository page (runs, success rate, commits, average duration, 30-day charts); full run history with a live log per run; an activity monitor with the worker's status, running backups and the audit log; banners for an offline worker, expiring tokens or jobs needing attention |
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

This guide takes you from a PC with nothing installed to GitVault running, and then to GitVault **starting by itself every time you turn on the PC**.

There are two ways to run it. Both give you the same web app at **http://127.0.0.1:8080**.

| | Option A: Node.js (recommended on a PC) | Option B: Docker (not tested yet) |
|---|---|---|
| You install | Node.js, git, MySQL | Docker with Compose v2 (MySQL comes with it) |
| Back up **folders on your PC** with your own git login | ✅ | ❌ (the container can't see your folders or git login) |
| Back up GitHub → GitHub with tokens | ✅ | ✅ |
| Settings | `.env` file | `compose.yaml` |

### Option A: Node.js, step by step

Do the steps in order. Most end with a ✅ check, so you know it worked before moving on.

| Your system | How GitVault runs | Tested |
|---|---|---|
| **Linux** | directly | ✅ Ubuntu 24.04 |
| **macOS** | directly | not yet |
| **Windows 10 / 11** | inside **WSL2**, which is Ubuntu running inside Windows (free, from Microsoft) | not yet |

You also need a GitHub account, an internet connection, and at least 1 GB of free disk space plus the size of the repositories you back up.

#### Step 1. Install the tools you need

You need **Node.js 24 or newer**, **git**, and **MySQL 8.0.16 or newer** (or MariaDB 10.5 or newer). Follow the part for your system only.

<details>
<summary><b>Linux (Ubuntu / Debian)</b></summary>

1. Install git, curl and the database:

   ```bash
   sudo apt update
   sudo apt install -y git curl mysql-server      # Debian: use mariadb-server instead of mysql-server
   sudo systemctl enable --now mysql              # start it now and on every boot (Debian: mariadb)
   ```

2. Install Node.js 24 with [nvm](https://github.com/nvm-sh/nvm):

   ```bash
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
   ```

   **Close the terminal, open a new one**, then:

   ```bash
   nvm install 24
   ```

3. Open the database console, ready for step 2:

   ```bash
   sudo mysql
   ```

On other distributions, install the same three tools with your package manager. The database service may be called `mysqld` or `mariadb`.

</details>

<details>
<summary><b>macOS</b></summary>

1. Install [Homebrew](https://brew.sh) if you don't have it (the command is on its home page). Follow the "Next steps" it prints at the end.
2. Install the tools and add them to your PATH:

   ```bash
   brew install git node@24 mysql@8.4
   echo "export PATH=\"$(brew --prefix)/opt/node@24/bin:$(brew --prefix)/opt/mysql@8.4/bin:\$PATH\"" >> ~/.zprofile
   source ~/.zprofile
   ```

3. Start MySQL now and at every login:

   ```bash
   brew services start mysql@8.4
   ```

4. Open the database console, ready for step 2:

   ```bash
   mysql -u root
   ```

   If you gave `root` a password earlier, use `mysql -u root -p`.

</details>

<details>
<summary><b>Windows 10 / 11</b></summary>

GitVault doesn't support running directly on Windows yet: your git login may not be found, a stuck backup may not be stopped, and closing GitVault can cut off a running backup. Inside WSL2 it runs as it does on Linux.

1. Open **PowerShell as Administrator** (right-click the Start button) and run:

   ```powershell
   wsl --install -d Ubuntu
   ```

2. Restart the PC if it asks you to. Open **Ubuntu** from the Start menu and choose a username and password. The password stays invisible while you type.
3. In the Ubuntu window, check that background services are available:

   ```bash
   systemctl is-system-running
   ```

   `running` or `degraded` are both fine. If it says `offline` or shows an error, run `wsl --update` and then `wsl --shutdown` in PowerShell, and open Ubuntu again.
4. Now follow the **Linux (Ubuntu / Debian)** part above **in the Ubuntu window**.

From here on, type every command in the **Ubuntu window**, not in PowerShell, unless a step says otherwise. Keep GitVault in your Ubuntu home folder (`~`), not under `/mnt/c`, where it would be much slower.

</details>

✅ **Check** (in another terminal):

```bash
node -v            # v24 or higher
git --version
mysql --version    # MySQL 8.0.16 or higher, or MariaDB 10.5 or higher
```

> **Using XAMPP, Laragon or MAMP on Linux or macOS?** You can keep its database if the version is new enough. XAMPP often includes MariaDB 10.4, which is too old.

#### Step 2. Create a database user

In the database console you just opened (`mysql>` or `MariaDB>`), paste these lines. Replace `choose-a-password` with your own, using letters and digits only to keep it simple:

```sql
CREATE USER 'gitvault'@'localhost' IDENTIFIED BY 'choose-a-password';
GRANT ALL PRIVILEGES ON gitvault.* TO 'gitvault'@'localhost';
exit
```

This user can only touch GitVault's own database. You need the password again in step 4.

#### Step 3. Download GitVault

```bash
cd ~
git clone https://github.com/jawadhossainmahi/GitVault.git
cd GitVault
npm ci --ignore-scripts
```

`npm ci` installs the exact library versions GitVault was tested with. `--ignore-scripts` stops packages from running their own install scripts, for safety.

On macOS, don't put GitVault in Desktop, Documents or Downloads: macOS can block background programs from reading those folders.

✅ **Check:** it ends with `added … packages` and no errors.

#### Step 4. Create your settings

```bash
cp .env.example .env
nano .env
```

`.env` is your own settings file. It is never uploaded to GitHub. Find these two lines and fill them in:

```ini
DB_USERNAME=gitvault
DB_PASSWORD=choose-a-password
```

Save with **Ctrl+O**, **Enter**, and close with **Ctrl+X**. You may also want to change:

| Setting | When to change it |
|---|---|
| `GITVAULT_PORT` | Another program already uses port 8080 |
| `GITVAULT_LOCAL_ROOTS` | You want to back up projects **outside your home folder**. List the folders, separated by commas: `GITVAULT_LOCAL_ROOTS=~/,/mnt/data/projects`. In WSL, your `C:` drive is `/mnt/c`, for example `~/,/mnt/c/Users/YourName/projects` |

Then run:

```bash
npm run setup
```

This creates the data folder, the encryption key and the database. It never overwrites existing files, so you can run it again at any time.

✅ **Check:** you see `✓ MySQL reachable at 127.0.0.1:3306; database "gitvault" is ready`. If not, correct `.env` and run `npm run setup` again.

> **Save a copy of `data/master_key`** somewhere safe, such as a password manager. It encrypts your saved GitHub tokens, and they can't be recovered without it.

#### Step 5. Build and start

```bash
npm run build
npm start
```

✅ **Check:** after a few seconds you see:

```
  ✓ GitVault is running (v0.1.0)

  Open:   http://localhost:8080
          http://127.0.0.1:8080
  Port:   8080   (listening on 127.0.0.1, this computer only)
  Worker: online

  Press Ctrl+C to stop.
```

#### Step 6. Create your account

Open **http://localhost:8080** in your browser (on Windows, your normal Windows browser). Choose a username and a password of at least 12 characters. You are the only user of this copy.

✅ **Check:** you see the **Overview** page, and the bottom of the sidebar shows **Worker online**.

GitVault works now, but only while that terminal is open. Do step 7 to start it automatically, then go to [Creating your first backup](#creating-your-first-backup).

#### Step 7. Start GitVault when the PC turns on

First stop the running GitVault with **Ctrl+C**. Then follow the part for your system, **inside the `GitVault` folder** (`cd ~/GitVault`). GitVault then runs in the background, without a terminal, and restarts itself if it crashes.

<details>
<summary><b>Linux</b></summary>

1. Create the service. Paste the whole block at once; it fills in your folder and Node.js path by itself:

   ```bash
   mkdir -p ~/.config/systemd/user
   cat > ~/.config/systemd/user/gitvault.service <<EOF
   [Unit]
   Description=GitVault

   [Service]
   WorkingDirectory=$PWD
   ExecStart="$(command -v node)" scripts/start.mjs
   Restart=on-failure
   RestartSec=10
   KillMode=mixed
   TimeoutStopSec=60

   [Install]
   WantedBy=default.target
   EOF
   ```

2. Turn it on:

   ```bash
   systemctl --user daemon-reload
   systemctl --user enable --now gitvault
   ```

3. Let it start when the PC turns on, even before you log in:

   ```bash
   sudo loginctl enable-linger "$USER"
   ```

✅ **Check:** `systemctl --user status gitvault` shows `active (running)`. Restart the PC and open http://localhost:8080 again.

| To | Run |
|---|---|
| Stop it for now | `systemctl --user stop gitvault` |
| Start it | `systemctl --user start gitvault` |
| See the log | `journalctl --user -u gitvault -f` |
| Turn automatic start off | `systemctl --user disable --now gitvault` |

</details>

<details>
<summary><b>macOS</b></summary>

1. Create the launch agent. Paste the whole block at once; it fills in your folder and the paths by itself:

   ```bash
   mkdir -p ~/Library/LaunchAgents ~/Library/Logs
   cat > ~/Library/LaunchAgents/gitvault.plist <<EOF
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
     <key>Label</key><string>gitvault</string>
     <key>WorkingDirectory</key><string>$PWD</string>
     <key>ProgramArguments</key>
     <array>
       <string>$(command -v node)</string>
       <string>scripts/start.mjs</string>
     </array>
     <key>EnvironmentVariables</key>
     <dict><key>PATH</key><string>$PATH</string></dict>
     <key>RunAtLoad</key><true/>
     <key>KeepAlive</key>
     <dict><key>SuccessfulExit</key><false/></dict>
     <key>ExitTimeOut</key><integer>60</integer>
     <key>StandardOutPath</key><string>$HOME/Library/Logs/gitvault.log</string>
     <key>StandardErrorPath</key><string>$HOME/Library/Logs/gitvault.log</string>
   </dict>
   </plist>
   EOF
   ```

2. Turn it on:

   ```bash
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/gitvault.plist
   ```

It starts each time you **log in** to your Mac.

✅ **Check:** http://localhost:8080 opens. Restart the Mac, log in, and check again.

| To | Run |
|---|---|
| Stop it for now | `launchctl stop gitvault` |
| Start it | `launchctl start gitvault` |
| See the log | `tail -f ~/Library/Logs/gitvault.log` |
| Turn automatic start off | `launchctl bootout gui/$(id -u)/gitvault`, then `rm ~/Library/LaunchAgents/gitvault.plist` |

</details>

<details>
<summary><b>Windows 10 / 11</b></summary>

There are two parts: GitVault starts with Ubuntu, and Ubuntu starts with Windows.

1. In the **Ubuntu window**, do all three steps of the **Linux** part above.
2. In a **normal PowerShell window** (not as Administrator), run this single command:

   ```powershell
   Set-Content -Encoding Ascii -Path "$([Environment]::GetFolderPath('Startup'))\gitvault.vbs" -Value 'CreateObject("WScript.Shell").Run "wsl.exe -d Ubuntu --exec sleep infinity", 0, False'
   ```

   It adds a small file to your Windows Startup folder that opens Ubuntu invisibly. Ubuntu needs this because Windows shuts it down when nothing is using it, even if GitVault is running.

It starts each time you **log in** to Windows.

✅ **Check:** restart the PC, log in, wait about 30 seconds and open http://localhost:8080.

- **If it doesn't open:** run `wsl -l -v` in PowerShell. If your Ubuntu has another name, such as `Ubuntu-24.04`, use that name in the command above and run it again.
- **Stop, start and logs:** use the commands in the Linux table, in the Ubuntu window.
- **Turn automatic start off:** press **Win + R**, type `shell:startup`, press Enter and delete `gitvault.vbs`. Also run the "turn off" command from the Linux table.

</details>

Good to know:

- **The PC was off or asleep at backup time?** GitVault catches up once when it runs again.
- **SSH key with a passphrase:** nobody is there to type it in the background, so backups can fail with an authentication error. Use a GitHub token, a git credential manager, or an SSH key without a passphrase used only for backups.
- **You moved the GitVault folder or changed your Node.js version?** Turn automatic start off, then do this step again, because it stores both paths.

#### Updating to a new version

1. Export the database first: **Security → Export GitVault's database**.
2. Stop GitVault: the "stop" command from step 7, or **Ctrl+C** if you started it with `npm start`.
3. Update:

   ```bash
   cd ~/GitVault
   git pull
   npm ci --ignore-scripts
   npm run build
   ```

4. Start it again: the "start" command from step 7, or `npm start`. The database is upgraded automatically.

#### If something goes wrong

If GitVault runs in the background, look at its log first (see the tables in step 7).

| What you see | What to do |
|---|---|
| `MySQL is not reachable at 127.0.0.1:3306` | The database isn't running. Linux/WSL: `sudo systemctl start mysql` (or `mariadb`). macOS: `brew services start mysql@8.4` |
| `MySQL refused the login` | `DB_USERNAME` or `DB_PASSWORD` in `.env` doesn't match step 2 |
| `The MySQL database "gitvault" does not exist` | Repeat the `GRANT` line of step 2, then run `npm run setup` |
| `MySQL … is too old` | Install MySQL 8.0.16+ or MariaDB 10.5+ |
| `GitVault is not built yet`, or the page is empty / 404 | Run `npm run build` |
| `EADDRINUSE` / port already in use | GitVault may already be running in the background. Otherwise change `GITVAULT_PORT` in `.env` |
| Browser shows `BAD_HOST` | Open exactly `http://localhost:<port>` or `http://127.0.0.1:<port>` |
| `GitVault may only read folders inside: …` | The project is outside the allowed folders: set `GITVAULT_LOCAL_ROOTS` (step 4) and restart GitVault |
| **Worker offline** | Restart GitVault and look for errors in its log |
| `node: command not found` | Close and reopen the terminal, or run `nvm use 24` |
| `Failed to connect to bus` (WSL) | Background services are off: see the Windows part of step 1 |

More help: [docs/10-deployment.md](docs/10-deployment.md) §9.

### Option B: Docker

> **Not tested on real Docker yet, and it may fail to log in to its MySQL container** (see [Project status](#project-status)). Use Option A for now.

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, macOS) or Docker Engine with Compose v2 (Linux). On Windows, run these commands in Git Bash or WSL:

```bash
git clone https://github.com/jawadhossainmahi/GitVault.git
cd GitVault

# 1. Create the master key that encrypts your GitHub tokens
mkdir -p secrets
head -c 32 /dev/urandom | base64 > secrets/master_key
chmod 600 secrets/master_key

# 2. Choose a random password for the bundled MySQL database
echo "DB_PASSWORD=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')" > .env.docker

# 3. Build and start (MySQL + web + worker)
docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps       # "web" becomes healthy within ~20 seconds
```

Open **http://127.0.0.1:8080** and create your account. Keep copies of `secrets/master_key` and `.env.docker` somewhere safe.

**Start with the PC:** the containers restart by themselves whenever Docker starts, so you only need Docker to start.
- **Windows, macOS:** Docker Desktop → Settings → General → **Start Docker Desktop when you sign in**.
- **Linux:** `sudo systemctl enable docker`.

**Update:**

```bash
docker compose --env-file .env.docker down      # waits up to 60 s for running backups to finish
git pull
docker compose --env-file .env.docker up -d --build
```

**Settings** are in `compose.yaml`, not `.env`. To use port 9090, for example, set `ports: ["127.0.0.1:9090:8080"]` and `GITVAULT_ALLOWED_HOSTS: localhost:9090,127.0.0.1:9090`. To browse the data with phpMyAdmin, run `docker compose --env-file .env.docker --profile tools up -d` and open http://127.0.0.1:8081.

## Creating your first backup

### The quick way: from a clone on your PC (no token)

Run GitVault with Node.js ([Option A](#option-a-nodejs-step-by-step)) as your own user, so it can use your git login. Then:

1. Create an empty **private** repository for the backup. Use the URL that matches how your git logs in: `git@github.com:you/app-backup.git` for SSH keys, `https://github.com/you/app-backup.git` for saved HTTPS credentials or a credential manager.
2. **New backup → A folder on this computer**: enter the clone's path and press **Check**.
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
3. In GitVault: **GitHub accounts → Add token**. It's checked with GitHub before being saved.
4. **New backup**: choose the source repository, the destination, the branches and a schedule, and say who authorized the backup. The draft is validated by the server as you go. The first backup starts right away.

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
- Run GitVault as your own user, never with `sudo`. When it
  [starts with the PC](#step-7-start-gitvault-when-the-pc-turns-on), it may not see an SSH agent or
  credential manager that is only unlocked in your desktop session, so test one backup after a restart.
- On Windows with WSL2, git inside Ubuntu doesn't use your Windows git login. Set up the login in Ubuntu.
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

## Opening GitVault on your phone

GitVault can be used from a phone (or a laptop) on the **same Wi-Fi or home network** as the PC it runs on, for checking backups, starting one, or changing a job. It is off by default.

1. In `.env`, set:
   ```bash
   GITVAULT_LAN=true
   ```
   and remove any `GITVAULT_BIND_HOST=127.0.0.1` line (older `.env` files have one; it keeps GitVault on this computer only).
2. Restart: `Ctrl+C`, then `npm start`. The start message lists the addresses to type on the phone:
   ```text
     This computer:  http://localhost:8080
     Phone (Wi-Fi):  http://192.168.1.101:8080   wlp2s0
                     http://my-pc.local:8080     name, if your network supports it
   ```
3. Open that address on the phone and log in with your GitVault password.

✅ **Check:** the Overview page opens on the phone. If it doesn't load:
- The phone must be on the same network (not mobile data, not a guest Wi-Fi).
- Allow the port in the PC's firewall. Ubuntu: `sudo ufw allow 8080/tcp`. Windows asks the first time: choose *Private networks*.
- The PC's address can change (DHCP). GitVault follows the change by itself; run `npm start` again to see the new address, or give the PC a fixed address in your router.

⚠️ With this on, **anyone on the network can reach the login page**, and the connection is plain HTTP (no padlock), so someone on the same Wi-Fi could read the traffic. Use it at home or on a network you trust, never on café or hotel Wi-Fi. Login attempts are still limited (5 failures → 15 min lockout), and GitVault only answers to this PC's own addresses, not to other host names. Docker installs publish on `127.0.0.1` only; this setting is for the Node.js install.

## Configuration

- **Option A (Node.js):** settings live in **`.env`** in the GitVault folder, read automatically at startup. Every setting is explained in [`.env.example`](.env.example). Real environment variables override `.env`. To use a different file, set `GITVAULT_ENV_FILE=/path/to/file`.
- **Option B (Docker):** settings live in `compose.yaml` (`environment:`). The Docker image doesn't read `.env`.

| Variable | Default | Purpose |
|---|---|---|
| `GITVAULT_PORT` | `8080` | Port of the web UI |
| `GITVAULT_LAN` | `false` | `true`: also open GitVault from a phone on the same Wi-Fi ([how](#opening-gitvault-on-your-phone)) |
| `GITVAULT_BIND_HOST` | `127.0.0.1` (`0.0.0.0` with `GITVAULT_LAN=true`) | Network interface to listen on. Usually leave it unset |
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

**v0.1.0.** All features are implemented and covered by automated tests, including an end-to-end browser test. Still to do before daily use: the Docker setup hasn't been run yet (its MySQL 8.4 container uses a login method that GitVault currently accepts only from a database on the same computer), automatic start hasn't been tried on macOS or Windows, and checks against real GitHub accounts are still open ([checklist](docs/08-testing.md#5-manual-checks-that-need-a-real-github-account)). Progress and decisions are tracked in [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md).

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

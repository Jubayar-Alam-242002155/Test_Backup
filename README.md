# GitVault

**Automatic backups of your GitHub repositories, with their full Git history, into repositories you control.**

GitVault runs on your own PC and you use it in your browser. Choose a repository, its branches and a schedule, and it keeps a safe copy up to date.

![The GitVault overview page](docs/screenshots/dashboard.png)

## Why use it?

You often work in repositories you don't own: your employer's, a client's, a friend's. You can lose access overnight, and a force-push can erase history. GitVault keeps your own copy.

- **Real Git backups.** Each backup is a normal GitHub repository you can clone and pull, not a ZIP file.
- **Never overwrites.** It only adds commits. If history was rewritten or a branch was deleted, it stops, leaves your backup as it was and tells you.
- **Automatic.** It runs on a schedule, or within about a minute of a new commit in a folder on your PC.
- **Private.** It runs on your computer, and saved GitHub tokens are encrypted.
- **Easy to check.** Charts, history and clear explanations, on your PC or [your phone](docs/guide/phone-access.md).

> Only back up repositories you're allowed to copy.

## Setup

Starting from a PC with nothing installed. Do the steps in order; each ✅ tells you it worked.

| Your system | Good to know |
|---|---|
| **Linux** | Tested on Ubuntu 24.04 |
| **macOS** | Should work, not tested yet |
| **Windows 10 / 11** | Runs inside WSL2 (Ubuntu inside Windows, free from Microsoft). Not tested yet |

You also need a GitHub account and at least 1 GB of free disk space, plus the size of your repositories.

### 1. Install the tools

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

### 2. Create a database user

In the database console you just opened (`mysql>` or `MariaDB>`), paste these lines. Replace `choose-a-password` with your own, using letters and digits only to keep it simple:

```sql
CREATE USER 'gitvault'@'localhost' IDENTIFIED BY 'choose-a-password';
GRANT ALL PRIVILEGES ON gitvault.* TO 'gitvault'@'localhost';
exit
```

This user can only touch GitVault's own database. You need the password again in step 4.

### 3. Download GitVault

```bash
cd ~
git clone https://github.com/jawadhossainmahi/GitVault.git
cd GitVault
npm ci --ignore-scripts
```

`npm ci` installs the exact library versions GitVault was tested with. `--ignore-scripts` stops packages from running their own install scripts, for safety.

On macOS, don't put GitVault in Desktop, Documents or Downloads: macOS can block background programs from reading those folders.

✅ **Check:** it ends with `added … packages` and no errors.

### 4. Create your settings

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

Every other setting is explained in [Settings](docs/guide/configuration.md).

Then run:

```bash
npm run setup
```

This creates the data folder, the encryption key and the database. It never overwrites existing files, so you can run it again at any time.

✅ **Check:** you see `✓ MySQL reachable at 127.0.0.1:3306; database "gitvault" is ready`. If not, correct `.env` and run `npm run setup` again.

> **Save a copy of `data/master_key`** somewhere safe, such as a password manager. It encrypts your saved GitHub tokens, and they can't be recovered without it.

### 5. Build and start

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

### 6. Create your account

Open **http://localhost:8080** in your browser (on Windows, your normal Windows browser). Choose a username and a password of at least 12 characters.

✅ **Check:** you see the **Overview** page, and the bottom of the sidebar shows **Worker online**.

**GitVault is ready.** If a step didn't work, see [Troubleshooting](docs/guide/updating-and-troubleshooting.md#if-something-goes-wrong).

## What to do next

1. **[Create your first backup](docs/guide/first-backup.md)** from a folder on your PC or straight from GitHub.
2. **[Start GitVault with your PC](docs/guide/autostart.md)**, so backups run without you. Until then, it only runs while the `npm start` terminal is open.
3. **[Open it on your phone](docs/guide/phone-access.md)** (optional).

To stop GitVault, press **Ctrl+C** in its terminal. To start it again, run `npm start` in the `GitVault` folder.

## Documentation

### Guides: using GitVault

Short, practical pages. You don't need to know how GitVault is built.

| Guide | Read it to |
|---|---|
| [Create and restore a backup](docs/guide/first-backup.md) | Set up a backup from a folder or with a GitHub token, and get your code back from one |
| [Start with the PC](docs/guide/autostart.md) | Run GitVault in the background on Linux, macOS or Windows; stop it, start it and see its log |
| [Access to GitHub](docs/guide/github-access.md) | Set up an SSH key, git login or token, and see where your secrets are kept |
| [Open it on your phone](docs/guide/phone-access.md) | Turn on access over your home Wi-Fi, and know the risks |
| [Settings](docs/guide/configuration.md) | Change the port, allowed folders, database, limits and history length |
| [Updating and troubleshooting](docs/guide/updating-and-troubleshooting.md) | Install a new version, or fix an error message |
| [Docker](docs/guide/docker.md) | Run it in containers instead (not tested yet) |

### Learn more about the project

| Page | What's inside |
|---|---|
| [How it works](docs/guide/how-it-works.md) | Every feature, the backup rules, screenshots, architecture, limitations and project status |
| [Security](docs/guide/security.md) | How tokens, your login and your backups are protected |
| [Development](docs/guide/development.md) | Tech stack, code layout, commands and tests |

### Design documents: how it was built

Detailed technical documents, one for each phase of the project. Read them if you want to change GitVault or understand its decisions.

| # | Document | What's inside |
|---|---|---|
| 01 | [Requirements](docs/01-srs.md) | The problem, who it's for, and what GitVault must and must not do |
| 02 | [Technology choices](docs/02-technology-evaluation.md) | The options compared, and why this stack was chosen |
| 03 | [High-level architecture](docs/03-high-level-architecture.md) | The web and worker processes, how data flows, and the key decisions |
| 04 | [Module design](docs/04-module-design.md) | The code modules, their interfaces and the sync algorithm |
| 05 | [Database design](docs/05-database-design.md) | Tables, constraints and how long data is kept (written for SQLite; see 12 for MySQL) |
| 06 | [API](docs/06-api-contract.md) | Every endpoint, its errors and its security rules |
| 07 | [Sync engine prototype](docs/07-sync-engine-prototype.md) | How the backup engine was proven with real Git before the app was built |
| 08 | [Testing](docs/08-testing.md) | What is tested, and the manual checks that are still open |
| 09 | [Security audit](docs/09-security-audit.md) | Threats, protections, problems found and accepted risks |
| 10 | [Deployment and operations](docs/10-deployment.md) | Docker details, backing up GitVault itself, servers and advanced troubleshooting |
| 11 | [Local sources](docs/11-local-sources.md) | How backups from a folder on your PC work, and their trade-offs |
| 12 | [MySQL](docs/12-mysql.md) | Why MySQL replaced SQLite, and what changed |

[Project status](docs/PROJECT_STATUS.md) lists what is finished, what is still open and every change so far.

## Found a problem?

Open an issue on this repository. For a security problem, please open a private security advisory instead.

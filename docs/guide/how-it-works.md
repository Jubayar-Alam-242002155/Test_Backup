[← Back to the README](../../README.md)

# How GitVault works

Every feature, the rules that protect your backups, the architecture, and the current limits.

## What happens on every backup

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

## More screenshots

| Choose branches | Schedule and confirm |
|---|---|
| ![Branch selection](../screenshots/wizard-branches.png) | ![Schedule](../screenshots/wizard-schedule.png) |

| Dark mode | On a phone |
|---|---|
| ![Overview in dark mode](../screenshots/dashboard-dark.png) | ![Repositories on a phone](../screenshots/mobile.png) |

| Source was force-pushed: the job stops | What happened and what to do |
|---|---|
| ![Needs attention](../screenshots/job-needs-attention.png) | ![Run detail](../screenshots/run-detail.png) |

## Architecture

```mermaid
flowchart LR
  B[Browser] -- "HTTP" --> W
  subgraph PC["Your PC"]
    W["web<br/>Express API + React UI<br/>runs migrations"]
    K["worker<br/>scheduler, run queue,<br/>sync engine"]
    D[("MySQL 8<br/>gitvault database")]
    M[("bare mirrors<br/>data/mirrors")]
    W <--> D
    K <--> D
    K <--> M
  end
  K -- "git over HTTPS + REST API" --> G[(GitHub)]
  W -- "REST API (discovery, token checks)" --> G
```

- **Two processes.** The web process serves the UI and the API; the worker runs backups. A long backup can never slow down the UI, and the UI can restart without interrupting a backup.
- **The database is the only link between them.** Runs are queued in MySQL and claimed atomically (`SELECT … FOR UPDATE`). Unique indexes guarantee one active run per job and one running backup per source repository.
- **Ports and adapters.** Business rules and the sync engine live in `packages/core` and talk to git, GitHub, the clock and the disk through small interfaces, so they can be tested against real local Git repositories.
- **One mirror per source repository**, keyed by GitHub's repository ID, so a rename or transfer doesn't create a duplicate.

The full design is in [High-level architecture](../03-high-level-architecture.md) and [Module design](../04-module-design.md).

## Limitations

- **GitHub only** for now. The sync engine is generic Git, so other providers can be added.
- **Git LFS objects and submodule contents are not copied.** They're detected and flagged instead.
- **Single user**, by design.
- **One-way per job.** Syncing both directions needs two jobs. Loops are refused.
- **Diverged branches are never merged or archived automatically.** You decide, for example by mapping the branch to a new destination name.
- Running behind an HTTPS reverse proxy on a server needs a `trust proxy` option that isn't implemented yet. See [10-deployment.md](../10-deployment.md#7-later-vps-or-nas).

## Project status

**v0.1.0.** All features are implemented and covered by automated tests, including an end-to-end browser test. Still to do before daily use: the Docker setup hasn't been run yet (its MySQL 8.4 container uses a login method that GitVault currently accepts only from a database on the same computer), automatic start hasn't been tried on macOS or Windows, and checks against real GitHub accounts are still open ([checklist](../08-testing.md#5-manual-checks-that-need-a-real-github-account)). Progress and decisions are tracked in [PROJECT_STATUS.md](../PROJECT_STATUS.md).

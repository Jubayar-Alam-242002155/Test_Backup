[← Back to the README](../../README.md)

# Settings

All the settings you can change, with their defaults. Restart GitVault after changing one.

- **Normal setup (Node.js):** settings live in **`.env`** in the GitVault folder, read automatically at startup. Every setting is explained in [`.env.example`](../../.env.example). Real environment variables override `.env`. To use a different file, set `GITVAULT_ENV_FILE=/path/to/file`.
- **[Docker](docker.md):** settings live in `compose.yaml` (`environment:`). The Docker image doesn't read `.env`.

| Variable | Default | Purpose |
|---|---|---|
| `GITVAULT_PORT` | `8080` | Port of the web UI |
| `GITVAULT_LAN` | `false` | `true`: also open GitVault from a phone on the same Wi-Fi ([how](phone-access.md)) |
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

Relative paths are relative to the GitVault folder, and `~/` means your home folder. Restoring GitVault's own database, the VPS setup and troubleshooting are in [10-deployment.md](../10-deployment.md).

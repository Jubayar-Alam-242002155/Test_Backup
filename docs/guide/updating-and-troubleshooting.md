[← Back to the README](../../README.md)

# Updating and troubleshooting

How to install a new version, and what to do when something doesn't work.

## Updating to a new version

1. Export the database first: **Security → Export GitVault's database**.
2. Stop GitVault: the "stop" command from [your system's table](autostart.md), or **Ctrl+C** if you started it with `npm start`.
3. Update:

   ```bash
   cd ~/GitVault
   git pull
   npm ci --ignore-scripts
   npm run build
   ```

4. Start it again: the "start" command from [your system's table](autostart.md), or `npm start`. The database is upgraded automatically.

## If something goes wrong

If GitVault runs in the background, look at its log first (the command is in [your system's table](autostart.md)).

| What you see | What to do |
|---|---|
| `MySQL is not reachable at 127.0.0.1:3306` | The database isn't running. Linux/WSL: `sudo systemctl start mysql` (or `mariadb`). macOS: `brew services start mysql@8.4` |
| `MySQL refused the login` | `DB_USERNAME` or `DB_PASSWORD` in `.env` doesn't match the user you created in [setup step 2](../../README.md#2-create-a-database-user) |
| `The MySQL database "gitvault" does not exist` | Repeat the `GRANT` line of [setup step 2](../../README.md#2-create-a-database-user), then run `npm run setup` |
| `MySQL … is too old` | Install MySQL 8.0.16+ or MariaDB 10.5+ |
| `GitVault is not built yet`, or the page is empty / 404 | Run `npm run build` |
| `EADDRINUSE` / port already in use | GitVault may already be running in the background. Otherwise change `GITVAULT_PORT` in `.env` |
| Browser shows `BAD_HOST` | Open exactly `http://localhost:<port>` or `http://127.0.0.1:<port>` |
| `GitVault may only read folders inside: …` | The project is outside the allowed folders: set `GITVAULT_LOCAL_ROOTS` in `.env` and restart GitVault |
| **Worker offline** | Restart GitVault and look for errors in its log |
| `node: command not found` | Close and reopen the terminal, or run `nvm use 24` |
| `Failed to connect to bus` (WSL) | Background services are off: see the Windows part of [setup step 1](../../README.md#1-install-the-tools) |

More help: [Deployment and operations, section 9](../10-deployment.md#9-troubleshooting).

[← Back to the README](../../README.md)

# Create and restore a backup

There are two ways to back up a repository. Choose per backup; you can mix both.

| | From a folder on your PC | With a GitHub token |
|---|---|---|
| You need | A clone on this PC and a working git login | A GitHub token |
| Backs up new commits | Within about a minute, and on a schedule | On a schedule |
| Works in Docker | No | Yes |

## From a folder on your PC

GitVault uses the git login your PC already has, so no token is needed ([how to set up and test it](github-access.md)). This doesn't work in Docker.

1. Create an empty **private** repository for the backup. Use the URL that matches how your git logs in: `git@github.com:you/app-backup.git` for SSH keys, `https://github.com/you/app-backup.git` for saved HTTPS credentials or a credential manager.
2. **New backup → A folder on this computer**: enter the clone's path and press **Check**.
   - Keep *The server's branches* and *fetch first* so teammates' commits are included.
   - Keep *Back up automatically* to back up within a minute of new commits.
3. **Destination → A git URL**: paste the backup URL, press **Check**, and say whether the repository is yours.
4. Choose branches, a schedule (the safety net) and who authorized the backup.

Details and trade-offs are in [Local sources](../11-local-sources.md).

## With a GitHub token

Use this for repositories you haven't cloned. It also works in Docker.

1. **Create a GitHub token.** GitHub → Settings → Developer settings → Personal access tokens → *Fine-grained tokens*:
   - for the **source** repositories: *Contents: Read-only*, *Metadata: Read-only*;
   - for the **backup** repositories: *Contents: Read and write*, *Metadata: Read-only*;
   - set an expiry date; organizations may need to approve the token.

   One token can do both if it has both sets of access. For repositories of another user where you're a collaborator, a classic token with the `repo` scope may be needed.
2. **Create an empty private repository** on GitHub to receive the backup.
3. In GitVault: **GitHub accounts → Add token**. It's checked with GitHub before being saved.
4. **New backup**: choose the source repository, the destination, the branches and a schedule, and say who authorized the backup. The draft is validated by the server as you go. The first backup starts right away.

## Restoring from a backup

Your backup is a normal GitHub repository, so you restore it with plain Git. The **Restore** tab on a repository's page shows the exact commands for each branch:

```bash
git clone --branch main https://github.com/you/api-backup.git api-backup-main
cd api-backup-main
git log -1 --format=%H     # compare with the commit shown in GitVault
```

### GitVault's own data

GitVault's own data (jobs, history, encrypted tokens) can be downloaded from **Security → Export GitVault's database** as a `.sql` file. To restore it, start GitVault once on an empty database so it creates the tables, stop it, and import the file in phpMyAdmin (**Import** tab). You also need the same master key. phpMyAdmin's **Export** tab or `mysqldump gitvault` work as well.

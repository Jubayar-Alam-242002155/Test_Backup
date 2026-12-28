[← Back to the README](../../README.md)

# How GitVault gets access to GitHub

What GitVault needs to read your repositories and write backups, and where your passwords and tokens are kept.

A repository URL only says *where* a repository is. To read a private repository or push a backup,
GitHub also needs to know *who you are*, and that account needs access to the repository. GitVault
never asks for your GitHub password. It gets access in one of two ways, chosen per backup job:

| | Your computer's git login | A GitHub token saved in GitVault |
|---|---|---|
| Used for | A folder on this computer as the source, any git URL as the destination | GitHub repositories picked from the list |
| What GitVault stores | Nothing: no password, key or token | The token, encrypted |
| Where the secret lives | Your SSH key or your git credential manager, as today | GitVault's database, encrypted with the key in `data/master_key` |
| Works in Docker | No (the container can't see your login) | Yes |

## 1. Your computer's git login (no token)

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
  [starts with the PC](autostart.md), it may not see an SSH agent or
  credential manager that is only unlocked in your desktop session, so test one backup after a restart.
- On Windows with WSL2, git inside Ubuntu doesn't use your Windows git login. Set up the login in Ubuntu.
- The **Check** buttons in the wizard run exactly this test for the folder and the destination URL.

## 2. A GitHub token saved in GitVault

1. Create a fine-grained token on GitHub (see [With GitHub tokens](first-backup.md#with-a-github-token)) and paste it on the **GitHub accounts** page.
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

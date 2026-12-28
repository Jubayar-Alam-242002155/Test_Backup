[← Back to the README](../../README.md)

# Security

How GitVault protects your tokens, your login and your backups.

GitVault holds tokens with access to source code, so security was part of the design from the start. The threat model, findings and accepted risks are in the [Security audit](../09-security-audit.md).

- **Tokens**: AES-256-GCM encrypted at rest with a separate master key file; validated with GitHub before saving; never returned by the API, written to logs, put in URLs or on command lines (git receives them through an askpass helper). See [How GitVault uses your GitHub credentials](github-access.md).
- **No ids in addresses**: links use an encrypted code (`/jobs/Xk3…`, 22 characters, derived from the master key) instead of database numbers; edited or guessed codes are rejected. This hides how many jobs and runs exist; access itself is still protected by the login.
- **Login**: Argon2id password hashing; lockout after 5 failed attempts for 15 minutes; only a hash of the session token is stored; HttpOnly, SameSite=Strict cookie.
- **Browser protections**: Host allow-list against DNS rebinding, Origin checks against CSRF, JSON-only API, strict Content Security Policy, no-store caching.
- **Git safety**: no shell; hooks and user git config disabled; HTTPS only; timeouts on every git command.
- **Container**: non-root user, read-only filesystem, all Linux capabilities dropped, published on `127.0.0.1` only.
- **Supply chain**: few dependencies, exact versions, lockfile, npm install scripts disabled; the runtime image contains only two native modules besides the bundled app.

Found a security problem? Please open a private security advisory on this repository instead of a public issue.

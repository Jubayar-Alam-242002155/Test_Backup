[← Back to the README](../../README.md)

# Run GitVault with Docker

Docker brings its own MySQL, so you install fewer tools. It can back up GitHub → GitHub with tokens, but **not folders on your PC**: a container can't see your folders or your git login.

> **Not tested on real Docker yet, and it may fail to log in to its MySQL container** (see [Project status](how-it-works.md#project-status)). Use the [normal setup](../../README.md#setup) for now.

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

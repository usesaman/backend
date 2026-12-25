# Moving from work to Saman

work is now called **Saman** and lives at <https://github.com/usesaman>. Work 0.5.0 is the last release
under the old name. A script moves your installation; run it once.

Your data stays: the database is copied, not changed, and the old settings and folders are kept.
Secrets (`JWT`, encryption and backup keys, passwords) keep their values.

## Docker Compose

In the folder that holds your `docker-compose.yml` and `.env`:

```bash
curl -fsSLO https://raw.githubusercontent.com/usesaman/backend/main/migrate/migrate.sh
bash migrate.sh --dry-run
bash migrate.sh
```

The script replaces `docker-compose.yml`. If you had changed it, copy your changes over from the
`before-saman-…` folder. Keep the folder name: it decides which volumes Compose uses.

## Linux and macOS without Docker

```bash
curl -fsSLO https://raw.githubusercontent.com/usesaman/backend/main/migrate/migrate.sh
sudo bash migrate.sh   # macOS: without sudo
```

## Windows Server without Docker

In an elevated PowerShell:

```powershell
Invoke-WebRequest https://raw.githubusercontent.com/usesaman/backend/main/migrate/migrate.ps1 -OutFile migrate.ps1
.\migrate.ps1
```

## Kubernetes (Helm) and NixOS

The script does not change these. Take a backup first (Admin > Backups).

- **Helm:** the chart is now `saman`. Keep your database and storage: set `secrets` with the same
  values under their `SAMAN_*` names, point `databaseUrl` at your existing database and reuse the
  uploads and backup volumes before you remove the old release.
- **NixOS:** import the new module and rename `services.work` to `services.saman`.

## Going back

If the script stops with an error it restarts work by itself. To go back later with Compose, copy the
two files from the `before-saman-…` folder over the new ones and run `docker compose up -d`. What you
entered in Saman after the move stays in the database `saman` and is not in work.

## What else to know

- Old `WORK_*` variables are still read, with a warning. Rename them when you get to it.
- Everyone signs in once again. Passwords, passkeys and API tokens stay valid.
- Old backups (`work-backup-….workbackup`) can still be listed and restored.
- Installed apps, webhooks and bridge messages keep working: the old names are sent and accepted too.

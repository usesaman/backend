# saman: backend

The API of [saman](https://github.com/usesaman/backend). It needs PostgreSQL 15+ and is used together with
[`ghcr.io/usesaman/frontend`](https://github.com/usesaman/frontend/pkgs/container/frontend).

**saman** is a self-hosted work-management tool: Kanban and Scrum boards, service desks, operations (alerts, on-call,
incidents), a wiki and an asset database, with one sign-in and your data on your server. MIT licensed.

![A Scrum board in saman](https://raw.githubusercontent.com/usesaman/backend/main/apps/docs/src/public/screenshots/board.png)

## Quick start (Docker Compose)

You need a Linux host with Docker (Compose plugin) and 2 GB of RAM.

```sh
mkdir saman && cd saman
curl -fsSLO https://raw.githubusercontent.com/usesaman/backend/main/packages/deploy/docker-compose.yml
curl -fsSL  https://raw.githubusercontent.com/usesaman/backend/main/packages/deploy/.env.example -o .env
```

Fill in `.env`:

```ini
SAMAN_BACKEND_IMAGE=ghcr.io/usesaman/backend:0.4.0
SAMAN_FRONTEND_IMAGE=ghcr.io/usesaman/frontend:0.4.0

POSTGRES_USER=saman
POSTGRES_DB=saman
POSTGRES_PASSWORD=   # openssl rand -hex 24

SAMAN_JWT_SECRET=     # openssl rand -base64 48
SAMAN_FRONTEND_URL=https://saman.example.com
```

```sh
docker compose up -d
```

The app listens on `127.0.0.1:3000`; put a reverse proxy with HTTPS in front of it. **The first account that
registers is the instance administrator.** Full guide: <https://usesaman.github.io/docs/>

## Tags

| Tag                             | What you get                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `0.4.0`                         | Exactly this release. **Use this in production**, so an upgrade is a deliberate change. |
| `0.4`                           | The newest patch release of 0.4.                                                        |
| `0`                             | The newest release of major version 0.                                                  |
| `latest`                        | The newest release. Fine for trying it out.                                             |
| `nightly`, `nightly-<yyyymmdd>` | Built every night from `main`. Not a release, not for production.                       |
| `sha-<commit>`                  | The build of one commit.                                                                |

Releases and their notes: <https://github.com/usesaman/backend/releases>. Run **backend and frontend at the same version**.
Every image is built for `linux/amd64` and `linux/arm64`.

## This image

|          |                                                                                                     |
| -------- | --------------------------------------------------------------------------------------------------- |
| Port     | `3001`. Set `SAMAN_BIND_ADDR=0.0.0.0:3001`; only the frontend needs to reach it, do not publish it. |
| User     | non-root (uid `10001`); works with a read-only root file system.                                    |
| Volumes  | `/data/uploads` (files), `/data/backups` (backups made in the app)                                  |
| Database | migrations run by themselves at start                                                               |

## Important settings

| Variable                                                  | Meaning                                                                |
| --------------------------------------------------------- | ---------------------------------------------------------------------- |
| `SAMAN_DATABASE_URL`                                      | **Required.** `postgres://user:password@host:5432/db`                  |
| `SAMAN_JWT_SECRET`                                        | **Required.** At least 32 bytes, `openssl rand -base64 48`             |
| `SAMAN_FRONTEND_URL`                                      | **Required.** The address people type in the browser                   |
| `SAMAN_ENCRYPTION_KEY`                                    | Enables two-factor authentication and Slack, `openssl rand -base64 32` |
| `SAMAN_SMTP_HOST`, `…_PORT`, `…_USER`, `…_PASS`, `…_FROM` | E-mail: password reset, invitations, notifications                     |
| `SAMAN_STORAGE`                                           | Where files go: `local` (default), `s3` or `azure`                     |
| `SAMAN_REGISTRATION_ENABLED`                              | `false` closes self-registration                                       |

Single sign-on (Google, GitHub, Microsoft, Slack, OIDC, SAML), backups, the AI assistant and everything else:
see the configuration reference.

## Links

- [Documentation](https://usesaman.github.io/docs/) · [Live demo](https://usesaman.github.io/docs/demo/)
- [Source code](https://github.com/usesaman/backend) · [Configuration reference](https://github.com/usesaman/backend/blob/main/apps/docs/src/CONFIGURATION.md)
- [Report a problem](https://github.com/usesaman/backend/issues) · [Security policy](https://github.com/usesaman/backend/blob/main/SECURITY.md)

# saman: frontend

The web app of [saman](https://github.com/usesaman/backend). It serves the interface and passes `/api/v1` on to
[`ghcr.io/usesaman/backend`](https://github.com/usesaman/backend/pkgs/container/backend), so it is the only container you publish.

**saman** is a self-hosted work-management tool: Kanban and Scrum boards, service desks, operations (alerts, on-call,
incidents), a wiki and an asset database, with one sign-in and your data on your server. MIT licensed.

![A Scrum board in saman](https://raw.githubusercontent.com/usesaman/backend/main/apps/docs/src/public/screenshots/board.png)

## Try it without installing anything else

The demo runs with made-up data in the browser; nothing is stored.

```sh
docker run --rm -p 3000:3000 -e DEMO_MODE=true ghcr.io/usesaman/frontend
```

Then open <http://localhost:3000>.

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

|      |                   |
| ---- | ----------------- |
| Port | `3000`            |
| User | non-root (`node`) |

| Variable      | Meaning                                          |
| ------------- | ------------------------------------------------ |
| `BACKEND_URL` | Where the backend is, e.g. `http://backend:3001` |
| `DEMO_MODE`   | `true` runs the demo without a backend           |

## Links

- [Documentation](https://usesaman.github.io/docs/) · [Live demo](https://usesaman.github.io/docs/demo/)
- [Source code](https://github.com/usesaman/backend) · [Configuration reference](https://github.com/usesaman/backend/blob/main/apps/docs/src/CONFIGURATION.md)
- [Report a problem](https://github.com/usesaman/backend/issues) · [Security policy](https://github.com/usesaman/backend/blob/main/SECURITY.md)

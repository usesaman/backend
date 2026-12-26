<div align="center">

<img src="https://raw.githubusercontent.com/usesaman/docs/main/src/public/logo.svg" alt="saman" width="72" height="72">

# saman

**Boards, service desks, operations, assets and a wiki you host yourself**:
one sign-in, one set of people, your data on your server.

[![CI](https://img.shields.io/github/actions/workflow/status/usesaman/saman/ci.yml?branch=main&label=CI)](https://github.com/usesaman/saman/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/usesaman/saman?label=release)](https://github.com/usesaman/saman/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[**Install**](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/install.md) · [**Docs**](https://usesaman.github.io/saman/docs/) · [**Demo**](https://usesaman.github.io/saman/demo/) · [**Configuration**](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/CONFIGURATION.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/board-dark.png">
  <img src="https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/board.png" alt="A Scrum board with the sprint goal and issues in four columns" width="900">
</picture>

</div>

## The apps

The app switcher in the top bar opens every app, once per workspace you belong to.

| App                | What it does                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Home**           | Where you are a member, what happened lately and what is assigned to you, across all apps.                                                                 |
| **Boards**         | Kanban and Scrum projects: board, backlog, sprints, list, table, calendar, timeline. Issues with keys like `WORK-12`, workflows, fields, automations.      |
| **Filters**        | A query language like JQL across all projects (`assignee = currentUser() AND status WAS Done`), saved and shared filters, and a query mode on every board. |
| **Service desks**  | A board type that takes requests through a portal and by e-mail; agents reply to the customer or write internal notes.                                     |
| **Operations**     | Alerts from your monitoring (Opsgenie-compatible API), on-call schedules, escalations and incidents with a post-incident review.                           |
| **Wiki**           | Spaces with page trees, live editing, templates, labels, page properties reports, comments, history, and guests invited to one space.                      |
| **Assets**         | A database for servers, services, devices and contracts: object types with inheritance, attributes, references, history, AQL search, objects on issues.    |
| **Administration** | People and their access, who may create workspaces, insights, the state of the deployment, backups, appearance, AI and the audit log.                      |

Also: an **AI assistant** on your own hardware (off until you connect a model), an **MCP server** for agents such as
Claude Code, **passkeys, authenticator codes and SSO** (Google, GitHub, Microsoft, Slack, OIDC, SAML), a documented
**REST API**, English and German, light and dark.

## A look inside

| Issue with its workflow status                                                                                    | Backlog and sprints                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| ![An issue with its status and details](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/issue.png)                               | ![The backlog with the active sprint](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/backlog.png)                                               |
| **Service desk: the customer's view in the portal**                                                               | **Service desk: the agent's view**                                                                                                |
| ![A request in the service portal with the conversation](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/servicedesk-portal.png) | ![The request as an issue, with its reporter and replies to the customer](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/servicedesk-agent.png) |
| **Operations: alerts**                                                                                            | **Operations: who is on call**                                                                                                    |
| ![Open alerts by priority](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/ops-alerts.png)                                       | ![On-call schedules with the shifts of two weeks](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/ops-oncall.png)                                |
| **Operations: an incident**                                                                                       | **Backups of the whole instance**                                                                                                 |
| ![An incident with its timeline, stakeholders and alerts](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/ops-incident.png)      | ![The backup settings: schedule, targets, restore and history](https://raw.githubusercontent.com/usesaman/docs/main/src/public/screenshots/backups.png)                      |

## Try it

The demo is the real frontend with made-up data in the browser; nothing is stored. Try it online at
**[usesaman.github.io/saman/demo](https://usesaman.github.io/saman/demo/)** ([Deutsch](https://usesaman.github.io/saman/demo/de/)), or run it yourself:

```sh
docker run --rm -p 3000:3000 -e DEMO_MODE=true ghcr.io/usesaman/frontend
```

## Install

A Linux host with Docker (Compose plugin) and 2 GB of RAM:

```sh
mkdir saman && cd saman
curl -fsSLO https://raw.githubusercontent.com/usesaman/saman/main/deploy/docker-compose.yml
curl -fsSL  https://raw.githubusercontent.com/usesaman/saman/main/deploy/.env.example -o .env
# fill in .env: image versions, POSTGRES_PASSWORD (openssl rand -hex 24), SAMAN_JWT_SECRET (openssl rand -base64 48)
docker compose up -d
```

Open <http://127.0.0.1:3000> and register: **the first account is the instance administrator.** By default only
administrators create workspaces; change that under **Administration → Permissions** or with
`SAMAN_WORKSPACE_CREATION`. For anything beyond a trial put HTTPS in front and set `SAMAN_FRONTEND_URL`. Run backend
and frontend at the same version. Details: [installation guide](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/install.md). No Docker? saman also installs natively on Linux, NixOS, macOS and Windows Server:
[install without Docker](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/install-native.md).

## Develop

This repository holds the whole app: an Nx workspace with the server (Rust API and database migrations) and the web
app in [`apps/frontend`](apps/frontend/README.md), the server in `apps/backend`,, `deploy/` (Compose, Helm, native install) and `migrate/`. The
documentation [usesaman/docs](https://github.com/usesaman/docs).

Rust (rustup), Node 26, PostgreSQL 15+, Docker.

```sh
cp deploy/.env.example .env     # fill in the required values, then load them into your shell
npm ci
npx nx run backend:serve        # Rust/Axum/SQLx API, runs its migrations at start
npx nx run frontend:dev         # web app on http://localhost:3000
```

Moving an installation of "work" here: [migrate/](migrate/README.md).

Tests, conventions and releases: [DEVELOPMENT.md](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/DEVELOPMENT.md). How the code is organised:
[ARCHITECTURE.md](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/ARCHITECTURE.md). Security: [SECURITY-MODEL.md](https://github.com/usesaman/saman/blob/main/apps/website/content/docs/SECURITY-MODEL.md) and
[SECURITY.md](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE). It keeps the copyright notice of the original project this code derives from.

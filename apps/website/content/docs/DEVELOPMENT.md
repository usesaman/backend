# Development

## Set up

Requirements: Node 26, Rust through [rustup](https://rustup.rs) (the toolchain is pinned in
`rust-toolchain.toml`), PostgreSQL 15+ (`citext` extension), Docker for images and the test emulators.

```sh
npm ci
cp deploy/.env.example .env     # fill in the required values; there are no defaults for secrets
npx nx run backend:serve      # the backend needs the SAMAN_* variables from .env in its environment
npx nx run frontend:dev       # regenerates the API client first, then starts Next.js
```

A quick way to get PostgreSQL: `docker run -d -p 5432:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine`
(local development only; `trust` means no password).

The repository is an Nx workspace: `apps/backend` (Rust), `apps/frontend` (the web app) and `apps/website` (this
documentation and the information page). Run tasks from the root with `npx nx`.

## Tests

| What                              | Command                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Rust unit tests                   | `npx nx run backend:test`                                                                                                     |
| Rust end-to-end (real PostgreSQL) | `DATABASE_URL=postgres://… npx nx run backend:test-ci`                                                                    |
| Frontend unit tests               | `npx nx run frontend:test`                                                                                                 |
| Browser end-to-end                | start backend and frontend (or the compose stack), then `PW_CHANNEL=chrome E2E_BASE_URL=http://localhost:3000 npx nx run frontend:e2e` |

The end-to-end tests marked `#[ignore]` need `DATABASE_URL`; `#[sqlx::test]` creates a throw-away database
for each test. Some also use local emulators and **skip themselves** when they are not configured:

| Emulator                               | Used by       | Start                                                                                                                                                                         | Variables                                                                  |
| -------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Mailpit](https://mailpit.axllent.org) | mail flows    | `docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit`                                                                                                                     | `TEST_SMTP_PORT=1025`, `TEST_MAILPIT_API=http://127.0.0.1:8025`            |
| S3Mock                                 | S3 storage    | `docker run -d -p 9090:9090 -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=saman-test adobe/s3mock`                                                                        | `TEST_S3_ENDPOINT=http://127.0.0.1:9090`, `TEST_S3_BUCKET=saman-test`      |
| Azurite                                | Azure storage | `docker run -d -p 10000:10000 -e AZURITE_ACCOUNTS="saman:$KEY" mcr.microsoft.com/azure-storage/azurite azurite-blob --blobHost 0.0.0.0` with `KEY=$(openssl rand -base64 32)` | `TEST_AZURE_ENDPOINT=http://127.0.0.1:10000`, `TEST_AZURE_ACCESS_KEY=$KEY` |

Test credentials are made up per run (`openssl rand`); never commit one.

The browser tests expect a stack with SMTP (for confirmation mails; Mailpit's web API at `E2E_MAILPIT_API`,
default `http://127.0.0.1:58025`) and `SAMAN_ENCRYPTION_KEY` (for two-factor authentication). Run against a
fresh database: the first account becomes the administrator, which `admin.spec.ts` relies on.

## Website, docs and the online demo

The **pages** workflow publishes one GitHub Pages site: the website at its root, the documentation below `docs/` and the
demo below `demo/` (English) and `demo/de/` (German). Build it locally with

```sh
npx nx run frontend:orval
PAGES_BASE=/saman/ node scripts/build-pages.mjs   # into dist/pages
```

The demo there is the frontend exported as static files (`STATIC_EXPORT=1`): no server, every page
rendered at build time, every API call answered in the browser from the made-up data in
`src/demo`. A dynamic route lists the addresses it is built with in
`src/demo/static-params.ts`, with some room for what visitors create; an address past that lands
on the site's 404 page, which sends it to the demo's start. The language switcher moves between the
two builds. A new dynamic route needs `export const generateStaticParams = staticParams.<name>`.

## Conventions

- **Commits and pull request titles:** `type(scope): subject`, checked for pull requests by
  `scripts/validate-pr-title.js`. Types: `feat`, `fix`, `docs`, `cleanup`, `chore`. Scopes: `core`, `repo`, `docs`,
  `deps`, `deploy`, and the folder names under `apps/` (`backend`, `frontend`, `website`).
- **Rust:** `cargo fmt` and `clippy -D warnings` must pass (`nx run-many -t format-check lint -p backend`). Comment the
  _why_; the code says what. Errors go through `ApiError`; handlers return `ApiResult`.
- **TypeScript:** `nx run frontend:lint` must pass with no errors. Use HeroUI components and design tokens, never
  hard-coded colours. Strings go through `next-intl` (`messages/en.json` and `de.json`, same keys in both).
- **Prettier:** `nx run frontend:format`.

## Recipes

**Add an endpoint**

1. Put the handler in `apps/backend/src/routes/<resource>.rs`. Take `AuthUser`, call `security::authz` for the
   resource's project, use an explicit request struct, bound SQL parameters.
2. Annotate it with `#[utoipa::path(...)]` (give it an `operation_id`) and register it with `routes!(...)`.
3. Register the router in `app.rs` if it is a new file.
4. Run `npx nx run frontend:api` and commit `apps/backend/openapi.json`; CI fails when it is stale.
5. Add an end-to-end test in `src/tests/` that covers who must **not** be allowed, not only the happy path.

**Add a migration**: a new `apps/backend/migrations/NNNN_name.sql` (never edit an applied one). Migrations
run at startup and in every `#[sqlx::test]`.

**Add a setting**: read it in `config/`, document it in `src/CONFIGURATION.md` and `deploy/.env.example`,
pass it through `deploy/docker-compose.yml`. Never give a secret a default.

**Add a translation key**: add it to both `messages/en.json` and `messages/de.json`.

**Change a theme token or the look**: use tokens (`bg-accent`, `text-muted`, ...); `lib/theme.ts` maps the
administrator's accent colour onto them.

## Running the whole stack in Docker

```sh
docker pull ghcr.io/usesaman/backend:edge && docker pull ghcr.io/usesaman/frontend:edge
cp deploy/.env.example .env                               # fill in the required values
docker compose -f deploy/docker-compose.yml --env-file .env up
```

Compose refuses to start when a secret is missing. Only `127.0.0.1:3000` is published; put a TLS-terminating
reverse proxy in front for production. `--profile dev` adds Mailpit.

## Releases and images

Releases are cut from `main` on a maintainer's machine: `npx nx release` derives the next version from the
conventional commits, tags `vX.Y.Z`, pushes the tag and creates the GitHub release with its notes (it needs a
`GITHUB_TOKEN` or `GH_TOKEN` of your own; `npx nx release --dry-run` shows what it would do). Publishing the release
builds `ghcr.io/usesaman/backend` and `ghcr.io/usesaman/frontend` as `X.Y.Z` and `latest`, and the install bundles.
Every push to `main` publishes both images as `edge`.
With the repository secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` the same images also go to Docker Hub
(`usesaman/backend` and `usesaman/frontend`; another namespace with the variable `DOCKERHUB_NAMESPACE`). The **publish**
workflow can be run by hand to copy an earlier release there.

# Configuration

Everything is configured through environment variables (`deploy/.env.example` is the annotated template).
**No secret has a default**: a missing or weak secret stops the server at startup. Settings that are not
secret can be changed later in the admin panel where noted.

## Required

| Variable             | Meaning                                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SAMAN_DATABASE_URL` | PostgreSQL connection string. Migrations run at startup.                                                                                            |
| `SAMAN_JWT_SECRET`   | At least 32 bytes (`openssl rand -base64 48`). Signs session tokens, derives other keys.                                                            |
| `SAMAN_FRONTEND_URL` | The public URL users open. `https://` in production (`http://localhost` is accepted for development). Used for links in mail, cookies and passkeys. |

## Server

| Variable                     | Default                 | Meaning                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SAMAN_BIND_ADDR`            | `127.0.0.1:3001`        | Where the backend listens. Do not publish it; the frontend proxies to it.                                                                                                                                                                                                                                                                          |
| `SAMAN_TRUSTED_PROXY_HOPS`   | `0`                     | How many proxies append to `X-Forwarded-For` before the backend. `1` behind the frontend (with or without a reverse proxy that overwrites the header); one more for each further proxy that appends. `0` uses the connection's address, so all clients share one rate-limit and lock-out budget. `SAMAN_TRUST_FORWARDED_FOR=true` still means `1`. |
| `SAMAN_REGISTRATION_ENABLED` | `true`                  | Close self-registration once your accounts exist.                                                                                                                                                                                                                                                                                                  |
| `SAMAN_WORKSPACE_CREATION`   | `admins`                | Who may start workspaces (and organisations) until an administrator sets it in the admin panel: `admins`, `granted` (admins and people given the right) or `everyone`.                                                                                                                                                                             |
| `SAMAN_AUTH_RATE_LIMIT`      | `10`                    | Sign-in and similar attempts per address and minute.                                                                                                                                                                                                                                                                                               |
| `SAMAN_RATE_LIMIT_BACKEND`   | `memory`                | `postgres` shares the counters between several instances.                                                                                                                                                                                                                                                                                          |
| `SAMAN_SCHEDULER`            | `true`                  | Run date-based automation triggers in this process. Safe on several instances.                                                                                                                                                                                                                                                                     |
| `BACKEND_URL` (frontend)     | `http://localhost:3001` | Where the Next.js proxy forwards `/api/v1`.                                                                                                                                                                                                                                                                                                        |

## AI assistant

The AI features are off until a self-hosted language model is set. An admin can set it in the app (Administration → AI), which wins over these variables; they are the default for instances that do not. See [AI assistant and MCP](/ai). The MCP server needs none of this.

| Variable                     | Default           | Meaning                                                                                                                                                          |
| ---------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SAMAN_AI_MODEL_URL`         | unset             | Base URL of your model server (OpenAI chat protocol: llama.cpp, Ollama, vLLM), e.g. `http://127.0.0.1:8081`. Unset and nothing set in the app = AI features off. |
| `SAMAN_AI_MODEL_NAME`        | `saman-assistant` | Sent as `model`; llama.cpp ignores it, Ollama needs it.                                                                                                          |
| `SAMAN_AI_MAX_OUTPUT_TOKENS` | `1024`            | Longest answer, 64 to 8000 tokens.                                                                                                                               |

## Accounts and sign-in

| Variable                                                                            | Meaning                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SAMAN_ENCRYPTION_KEY`                                                              | 32 bytes, base64 (`openssl rand -base64 32`). Encrypts stored tokens, authenticator secrets and [every stored file](/operate#encryption-at-rest). **Without it two-factor authentication and Slack are unavailable and files are stored as they are.** |
| `SAMAN_REQUIRE_EMAIL_VERIFICATION`                                                  | Sign-ups must confirm their address. Unset = on whenever SMTP is configured.                                                                                                                                                                           |
| `SAMAN_WEBAUTHN_RP_ID`                                                              | Passkeys are bound to a domain, by default the host of `SAMAN_FRONTEND_URL`. Set a parent domain to share passkeys across subdomains.                                                                                                                  |
| `SAMAN_SSO_GOOGLE_CLIENT_ID` / `_CLIENT_SECRET`                                     | Sign in with Google. Redirect URI: `<SAMAN_FRONTEND_URL>/api/v1/auth/sso/google/callback`                                                                                                                                                              |
| `SAMAN_SSO_GITHUB_CLIENT_ID` / `_CLIENT_SECRET`                                     | Sign in with GitHub (`.../sso/github/callback`).                                                                                                                                                                                                       |
| `SAMAN_SSO_MICROSOFT_CLIENT_ID` / `_CLIENT_SECRET` / `SAMAN_SSO_MICROSOFT_TENANT`   | Sign in with Microsoft. The tenant (id or domain) is required; `common`, `organizations` and `consumers` are refused.                                                                                                                                  |
| `SAMAN_SSO_SLACK_CLIENT_ID` / `_CLIENT_SECRET`                                      | "Sign in with Slack" (a separate app from the notification app).                                                                                                                                                                                       |
| `SAMAN_SSO_OIDC_ISSUER`, `SAMAN_SSO_OIDC_CLIENT_ID`, `SAMAN_SSO_OIDC_CLIENT_SECRET` | Any OpenID Connect provider (Keycloak, Okta, Auth0, ...). The endpoints come from `<issuer>/.well-known/openid-configuration` at startup; the ID token is verified.                                                                                    |
| `SAMAN_SSO_OIDC_NAME`                                                               | Label of the button (default "OpenID Connect").                                                                                                                                                                                                        |
| `SAMAN_SSO_OIDC_TRUST_EMAIL`                                                        | The provider does not send `email_verified` but you run it yourself.                                                                                                                                                                                   |
| `SAMAN_SSO_OIDC_ALLOW_HTTP`                                                         | Allow an `http://` issuer. Local testing only.                                                                                                                                                                                                         |
| `SAMAN_SAML_IDP_METADATA_FILE`                                                      | Path to the IdP's metadata XML. The IdP must sign the assertion. ACS URL `<SAMAN_FRONTEND_URL>/api/v1/auth/saml/acs`, SP metadata at `.../auth/saml/metadata`.                                                                                         |
| `SAMAN_SAML_ENTITY_ID`, `SAMAN_SAML_SP_KEY_FILE`                                    | SP entity id (default: the metadata URL); optional PKCS#8 PEM to sign requests.                                                                                                                                                                        |

The first account created on an instance is its administrator. `saman-backend make-admin <e-mail>` promotes
another. Name, description, favicon and accent colour are changed in the admin panel (`/admin`).

## E-mail

| Variable                                                                                            | Meaning                                                                                                         |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `SAMAN_SMTP_HOST`, `SAMAN_SMTP_PORT` (587), `SAMAN_SMTP_USER`, `SAMAN_SMTP_PASS`, `SAMAN_SMTP_FROM` | Outgoing mail: password reset, confirmation, invitations, notifications, automations. Empty host disables mail. |
| `SAMAN_SMTP_TLS`                                                                                    | `starttls` (default), `tls` or `none` (only for a local test relay).                                            |

## Service desks

A service desk takes requests by e-mail in two ways: an address of
its own on a domain of the instance, read from one catch-all mailbox configured here, and mailboxes
of a customer's own mail server, which a desk's admins connect in **Project settings → Service
desk** (that needs `SAMAN_ENCRYPTION_KEY`; the password is stored encrypted). Mail is read once a
minute by the scheduler (`SAMAN_SCHEDULER`). Replies and status changes reach the reporter through
the SMTP settings above.

| Variable                                                       | Meaning                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `SAMAN_SERVICEDESK_MAIL_DOMAIN`                                | Domain of the desks' own addresses (`help.example.com` gives `it@help.example.com`). Empty: desks have no address of their own. |
| `SAMAN_SERVICEDESK_MAIL_USER`                                  | With a single mailbox instead of a catch-all domain: desks get `<user>+<desk>@<domain>` (plus addressing).                      |
| `SAMAN_SERVICEDESK_IMAP_HOST`, `_PORT` (993), `_USER`, `_PASS` | The mailbox all of these addresses are delivered to (IMAP over TLS). Required with the domain.                                  |
| `SAMAN_SERVICEDESK_IMAP_FOLDER`                                | Folder to read (`INBOX`).                                                                                                       |
| `SAMAN_SERVICEDESK_IMAP_INSECURE`                              | `true`: plain IMAP without TLS. Only for a local test server.                                                                   |
| `SAMAN_SERVICEDESK_ALLOW_PRIVATE`                              | `true`: mailboxes connected by desks may be on internal addresses. Off by default (SSRF protection).                            |

## Backups

| Variable           | Meaning                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `SAMAN_BACKUP_DIR` | Folder of the **Server** backup target and of archives being put together (`backups`; `/data/backups` in the image).     |
| `SAMAN_BACKUP_KEY` | 32 bytes, base64 (`openssl rand -base64 32`). Encrypts backup archives. Without it they are not encrypted; keep it safe. |

## Files

| Variable                                                                                                                                 | Meaning                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `SAMAN_STORAGE`                                                                                                                          | `local` (default), `s3` or `azure`. The bucket or container must be private and must exist.                     |
| `SAMAN_UPLOAD_DIR`, `SAMAN_MAX_UPLOAD_BYTES`                                                                                             | Local directory (default `uploads`) and the size limit (default 5 MiB).                                         |
| `SAMAN_S3_BUCKET`, `SAMAN_S3_REGION`, `SAMAN_S3_ENDPOINT`, `SAMAN_S3_ACCESS_KEY_ID`, `SAMAN_S3_SECRET_ACCESS_KEY`, `SAMAN_S3_ALLOW_HTTP` | S3 or any S3-compatible service. Without keys the environment's identity (instance role, web identity) is used. |
| `SAMAN_AZURE_ACCOUNT`, `SAMAN_AZURE_CONTAINER`, `SAMAN_AZURE_ACCESS_KEY`, `SAMAN_AZURE_ENDPOINT`, `SAMAN_AZURE_ALLOW_HTTP`               | Azure Blob Storage. Without a key a managed identity is used.                                                   |

## Integrations and automations

| Variable                                   | Default        | Meaning                                                                                                                                 |
| ------------------------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `SAMAN_SLACK_CLIENT_ID` / `_CLIENT_SECRET` | -              | Slack notifications (needs `SAMAN_ENCRYPTION_KEY`).                                                                                     |
| `SAMAN_WEBHOOK_ALLOW_PRIVATE`              | `false`        | Let automations call internal addresses (SSRF protection off; local development only).                                                  |
| `SAMAN_WEBHOOK_ALLOW_HTTP`                 | `false`        | Allow plain `http://` webhook targets.                                                                                                  |
| `SAMAN_ALLOW_EXTERNAL_EMAIL`               | `false`        | Let automations mail addresses that are not project members.                                                                            |
| `SAMAN_UPDATE_CHECK`                       | `true`         | Ask GitHub twice a day for the newest release and tell administrators. Sends nothing about the instance.                                |
| `SAMAN_VERSION`                            | from the image | The release the image belongs to; set by the published images, not by you.                                                              |
| `SAMAN_IMPORT_ALLOW_PRIVATE`               | `false`        | Let Jira/Confluence imports read from internal addresses (Data Center on your network).                                                 |
| `SAMAN_IMPORT_ALLOW_HTTP`                  | `false`        | Let imports read from plain `http://` addresses.                                                                                        |
| `SAMAN_DEFAULT_REPOSITORIES`               | `true`         | Add the app repositories Saman brings itself. They are read from GitHub; set `false` on a server without internet access.                |
| `SAMAN_EXTENSIONS_ALLOW_PRIVATE`           | `false`        | Let app repositories be on internal addresses (a repository on your intranet).                                                          |
| `SAMAN_EXTENSIONS_REFRESH_MINUTES`         | `60`           | How often the index of each app repository is read again (5 to 10080; `0` switches it off). A revocation takes effect at the next read. |
| `SAMAN_EXTENSIONS_ALLOW_HTTP`              | `false`        | Let app repositories use plain `http://`; for trying things out only.                                                                   |

## Retention

Days after which the daily clean-up removes records about people; `0` keeps them for good. See
[Privacy and the GDPR](./privacy#how-long).

| Variable                            | Default | Records                                                  |
| ----------------------------------- | ------- | -------------------------------------------------------- |
| `SAMAN_RETAIN_AUDIT_DAYS`           | `365`   | Administration log                                       |
| `SAMAN_RETAIN_NOTIFICATIONS_DAYS`   | `90`    | Notifications                                            |
| `SAMAN_RETAIN_AUTOMATION_RUNS_DAYS` | `30`    | Automation runs                                          |
| `SAMAN_RETAIN_SESSIONS_DAYS`        | `30`    | Ended sessions with IP address and browser               |
| `SAMAN_RETAIN_IMPORTS_DAYS`         | `30`    | Raw copies, problems and access keys of finished imports |

## One-off commands

| Command                                                      | Needs                                                                  |
| ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `saman-backend openapi`                                      | nothing; prints the OpenAPI document                                   |
| `saman-backend make-admin <e-mail>`                          | the usual configuration                                                |
| `saman-backend migrate-upstream [--dry-run] [--schema NAME]` | `SAMAN_MIGRATE_SOURCE_URL`, see [DATA-MIGRATION.md](DATA-MIGRATION.md) |

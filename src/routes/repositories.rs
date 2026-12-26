//! Git repositories of a board (GitHub, Azure DevOps, GitLab, Gitea/Forgejo, any other): managed by
//! the board's admins, fed by the repository's webhook, shown on the issues it names.

use axum::{
    body::Bytes,
    extract::{ConnectInfo, DefaultBodyLimit, Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use utoipa::ToSchema;
use utoipa_axum::{router::OpenApiRouter, routes};
use uuid::Uuid;

use super::OkOut;
use crate::{
    error::{ApiError, ApiResult},
    security::auth::{random_token, AuthUser},
    security::authz::{require_card_role, require_list_role, Role},
    services::{
        integrations::{decrypt, encrypt},
        repos::{
            self,
            events::{self, Provider},
            Connection,
        },
    },
    state::AppState,
};

const MAX_PER_LIST: i64 = 20;
/// A push with many commits is large; GitHub caps its payloads at 25 MiB, ordinary ones are far less.
const MAX_HOOK_BYTES: usize = 5 * 1024 * 1024;

pub fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(list_repositories, create_repository))
        .routes(routes!(update_repository, delete_repository))
        .routes(routes!(rotate_repository_secret))
        .routes(routes!(card_development))
        .routes(routes!(import_issues))
        .merge(
            OpenApiRouter::new()
                .routes(routes!(repository_hook))
                .layer(DefaultBodyLimit::max(MAX_HOOK_BYTES)),
        )
}

#[derive(Serialize, ToSchema, sqlx::FromRow)]
pub struct GitRepositoryOut {
    pub id: Uuid,
    pub list_id: Uuid,
    /// `github`, `azure_devops`, `gitlab`, `gitea` (also Forgejo) or `git` (any other).
    pub provider: String,
    pub repo_url: String,
    /// Where an issue goes when a branch or commit names it.
    pub branch_stage: Option<Uuid>,
    /// Where it goes when a pull request for it is opened.
    pub review_stage: Option<Uuid>,
    /// Where it goes when that pull request is merged.
    pub merged_stage: Option<Uuid>,
    pub enabled: bool,
    /// Whether an access token is stored (it is never sent back).
    pub has_token: bool,
    /// Issues (Azure DevOps: work items) and their comments are kept in step both ways.
    pub sync_issues: bool,
    /// Azure DevOps only: the work item type that stands for an issue.
    pub issue_type: String,
    pub last_event_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    /// The address to enter as webhook at the repository.
    #[sqlx(default)]
    pub webhook_url: String,
}

const COLS: &str = "id, list_id, provider, repo_url, branch_stage, review_stage, merged_stage, enabled, token_enc IS NOT NULL AS has_token, sync_issues, issue_type, last_event_at, last_error";

#[derive(Serialize, ToSchema)]
pub struct GitRepositoryList {
    /// False while the server has no `SAMAN_ENCRYPTION_KEY`; repositories cannot be connected then.
    pub available: bool,
    pub repositories: Vec<GitRepositoryOut>,
}

/// A connection with its secret, which is only ever shown when it is made.
#[derive(Serialize, ToSchema)]
pub struct GitRepositorySecretOut {
    pub repository: GitRepositoryOut,
    pub secret: String,
}

#[derive(Deserialize, ToSchema)]
pub struct GitRepositoryBody {
    pub provider: String,
    pub repo_url: String,
    pub branch_stage: Option<Uuid>,
    pub review_stage: Option<Uuid>,
    pub merged_stage: Option<Uuid>,
    /// Needed for issue sync.
    pub token: Option<String>,
    #[serde(default)]
    pub sync_issues: bool,
    /// Azure DevOps only; `Issue` if left out.
    pub issue_type: Option<String>,
}

/// Replaces the settings; the provider stays.
#[derive(Deserialize, ToSchema)]
pub struct GitRepositoryUpdate {
    pub repo_url: String,
    pub branch_stage: Option<Uuid>,
    pub review_stage: Option<Uuid>,
    pub merged_stage: Option<Uuid>,
    pub enabled: bool,
    /// Left out: the stored token stays. Empty: it is removed.
    pub token: Option<String>,
    #[serde(default)]
    pub sync_issues: bool,
    pub issue_type: Option<String>,
}

fn bad(msg: &str) -> ApiError {
    ApiError::BadRequest(msg.into())
}

fn key(s: &AppState) -> ApiResult<&[u8; 32]> {
    s.config
        .encryption_key
        .as_ref()
        .ok_or_else(|| bad("connecting repositories needs SAMAN_ENCRYPTION_KEY on the server"))
}

fn with_url(s: &AppState, mut r: GitRepositoryOut) -> GitRepositoryOut {
    r.webhook_url = format!("{}/api/v1/repo-hooks/{}", s.config.frontend_url, r.id);
    r
}

async fn one(s: &AppState, id: Uuid) -> ApiResult<GitRepositoryOut> {
    let r: GitRepositoryOut = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLS} FROM repo_connections WHERE id = $1"
    )))
    .bind(id)
    .fetch_optional(&s.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    Ok(with_url(s, r))
}

fn clean_url(raw: &str) -> ApiResult<String> {
    let url = raw.trim().trim_end_matches('/');
    let ok = reqwest::Url::parse(url).is_ok_and(|u| {
        matches!(u.scheme(), "https" | "http") && u.host_str().is_some() && u.password().is_none()
    });
    if !ok || url.len() > 500 {
        return Err(bad(
            "the repository address must be a web address (https://…)",
        ));
    }
    Ok(url.to_owned())
}

async fn check_stages(s: &AppState, list: Uuid, stages: [Option<Uuid>; 3]) -> ApiResult<()> {
    let wanted: Vec<Uuid> = stages.into_iter().flatten().collect();
    let (missing,): (bool,) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM unnest($1::uuid[]) w(id)
                         WHERE NOT EXISTS (SELECT 1 FROM list_stages t WHERE t.id = w.id AND t.list_id = $2))",
    )
    .bind(&wanted)
    .bind(list)
    .fetch_one(&s.db)
    .await?;
    if missing {
        return Err(bad("stage does not belong to this list"));
    }
    Ok(())
}

fn clean_token(raw: &str) -> ApiResult<&str> {
    let t = raw.trim();
    if t.len() > 500 || !t.chars().all(|c| c.is_ascii_graphic()) {
        return Err(bad("this is not an access token"));
    }
    Ok(t)
}

fn clean_type(raw: Option<String>) -> ApiResult<String> {
    let t = raw.unwrap_or_default().trim().to_owned();
    if t.chars().count() > 100 || t.contains(['/', '?', '#', '%']) {
        return Err(bad("this is not a work item type"));
    }
    Ok(t)
}

async fn check_sync(
    s: &AppState,
    list: Uuid,
    id: Uuid,
    provider: &str,
    has_token: bool,
) -> ApiResult<()> {
    if Provider::parse(provider) == Some(Provider::Git) {
        return Err(bad("a plain Git server has no issues to sync"));
    }
    if !has_token {
        return Err(bad("issue sync needs an access token"));
    }
    let (taken,): (bool,) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM repo_connections WHERE list_id = $1 AND sync_issues AND id <> $2)",
    )
    .bind(list)
    .bind(id)
    .fetch_one(&s.db)
    .await?;
    if taken {
        return Err(bad("another repository of this board already syncs issues"));
    }
    Ok(())
}

/// The board a connection belongs to, for a caller who may manage it.
async fn managed(s: &AppState, user: &AuthUser, id: Uuid) -> ApiResult<Uuid> {
    let (list,): (Uuid,) = sqlx::query_as("SELECT list_id FROM repo_connections WHERE id = $1")
        .bind(id)
        .fetch_optional(&s.db)
        .await?
        .ok_or(ApiError::NotFound)?;
    require_list_role(&s.db, user.id, list, Role::Admin).await?;
    Ok(list)
}

#[utoipa::path(get, operation_id = "listGitRepositories", path = "/lists/{id}/repositories", tag = "git-repositories",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = GitRepositoryList), (status = 403), (status = 404)), security(("bearer" = [])))]
async fn list_repositories(
    State(s): State<AppState>,
    user: AuthUser,
    Path(list): Path<Uuid>,
) -> ApiResult<Json<GitRepositoryList>> {
    require_list_role(&s.db, user.id, list, Role::Admin).await?;
    let rows: Vec<GitRepositoryOut> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLS} FROM repo_connections WHERE list_id = $1 ORDER BY created_at, id"
    )))
    .bind(list)
    .fetch_all(&s.db)
    .await?;
    Ok(Json(GitRepositoryList {
        available: s.config.encryption_key.is_some(),
        repositories: rows.into_iter().map(|r| with_url(&s, r)).collect(),
    }))
}

#[utoipa::path(post, operation_id = "createGitRepository", path = "/lists/{id}/repositories", tag = "git-repositories",
    params(("id" = Uuid, Path)), request_body = GitRepositoryBody,
    responses((status = 200, body = GitRepositorySecretOut), (status = 400), (status = 403), (status = 404)), security(("bearer" = [])))]
async fn create_repository(
    State(s): State<AppState>,
    user: AuthUser,
    Path(list): Path<Uuid>,
    Json(b): Json<GitRepositoryBody>,
) -> ApiResult<Json<GitRepositorySecretOut>> {
    require_list_role(&s.db, user.id, list, Role::Admin).await?;
    let key = key(&s)?;
    Provider::parse(&b.provider).ok_or_else(|| bad("unknown provider"))?;
    let url = clean_url(&b.repo_url)?;
    check_stages(&s, list, [b.branch_stage, b.review_stage, b.merged_stage]).await?;
    let (count,): (i64,) =
        sqlx::query_as("SELECT count(*) FROM repo_connections WHERE list_id = $1")
            .bind(list)
            .fetch_one(&s.db)
            .await?;
    if count >= MAX_PER_LIST {
        return Err(bad("this board has too many repositories"));
    }
    let id = Uuid::new_v4();
    let secret = random_token();
    let token = clean_token(b.token.as_deref().unwrap_or_default())?;
    if b.sync_issues {
        check_sync(&s, list, id, &b.provider, !token.is_empty()).await?;
    }
    let token = (!token.is_empty()).then(|| encrypt(key, &repos::token_aad(id), token.as_bytes()));
    sqlx::query(
        "INSERT INTO repo_connections (id, list_id, provider, repo_url, secret_enc, branch_stage, review_stage, merged_stage, created_by, token_enc, sync_issues, issue_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
    )
    .bind(id)
    .bind(list)
    .bind(&b.provider)
    .bind(url)
    .bind(encrypt(key, id.as_bytes(), secret.as_bytes()))
    .bind(b.branch_stage)
    .bind(b.review_stage)
    .bind(b.merged_stage)
    .bind(user.id)
    .bind(token)
    .bind(b.sync_issues)
    .bind(clean_type(b.issue_type)?)
    .execute(&s.db)
    .await?;
    Ok(Json(GitRepositorySecretOut {
        repository: one(&s, id).await?,
        secret,
    }))
}

#[utoipa::path(put, operation_id = "updateGitRepository", path = "/repositories/{id}", tag = "git-repositories",
    params(("id" = Uuid, Path)), request_body = GitRepositoryUpdate,
    responses((status = 200, body = GitRepositoryOut), (status = 400), (status = 403), (status = 404)), security(("bearer" = [])))]
async fn update_repository(
    State(s): State<AppState>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(b): Json<GitRepositoryUpdate>,
) -> ApiResult<Json<GitRepositoryOut>> {
    let list = managed(&s, &user, id).await?;
    let url = clean_url(&b.repo_url)?;
    check_stages(&s, list, [b.branch_stage, b.review_stage, b.merged_stage]).await?;
    let now = one(&s, id).await?;
    let token = b.token.as_deref().map(clean_token).transpose()?;
    if b.sync_issues {
        let has = token.map_or(now.has_token, |t| !t.is_empty());
        check_sync(&s, list, id, &now.provider, has).await?;
    }
    if let Some(t) = token {
        let sealed = match t {
            "" => None,
            t => Some(encrypt(key(&s)?, &repos::token_aad(id), t.as_bytes())),
        };
        sqlx::query("UPDATE repo_connections SET token_enc = $2 WHERE id = $1")
            .bind(id)
            .bind(sealed)
            .execute(&s.db)
            .await?;
    }
    sqlx::query(
        "UPDATE repo_connections SET repo_url = $2, branch_stage = $3, review_stage = $4, merged_stage = $5,
                enabled = $6, sync_issues = $7, issue_type = $8, last_error = NULL WHERE id = $1",
    )
    .bind(id)
    .bind(url)
    .bind(b.branch_stage)
    .bind(b.review_stage)
    .bind(b.merged_stage)
    .bind(b.enabled)
    .bind(b.sync_issues)
    .bind(clean_type(b.issue_type)?)
    .execute(&s.db)
    .await?;
    Ok(Json(one(&s, id).await?))
}

#[utoipa::path(delete, operation_id = "deleteGitRepository", path = "/repositories/{id}", tag = "git-repositories",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = OkOut), (status = 403), (status = 404)), security(("bearer" = [])))]
async fn delete_repository(
    State(s): State<AppState>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<OkOut>> {
    managed(&s, &user, id).await?;
    sqlx::query("DELETE FROM repo_connections WHERE id = $1")
        .bind(id)
        .execute(&s.db)
        .await?;
    Ok(Json(OkOut { ok: true }))
}

#[utoipa::path(post, operation_id = "rotateGitRepositorySecret", path = "/repositories/{id}/secret", tag = "git-repositories",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = GitRepositorySecretOut), (status = 400), (status = 403), (status = 404)), security(("bearer" = [])))]
async fn rotate_repository_secret(
    State(s): State<AppState>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<GitRepositorySecretOut>> {
    managed(&s, &user, id).await?;
    let secret = random_token();
    sqlx::query("UPDATE repo_connections SET secret_enc = $2 WHERE id = $1")
        .bind(id)
        .bind(encrypt(key(&s)?, id.as_bytes(), secret.as_bytes()))
        .execute(&s.db)
        .await?;
    Ok(Json(GitRepositorySecretOut {
        repository: one(&s, id).await?,
        secret,
    }))
}

#[derive(Serialize, ToSchema)]
pub struct GitImportOut {
    /// Open issues of the repository that are new on the board.
    pub imported: u32,
}

#[utoipa::path(post, operation_id = "importGitRepositoryIssues", path = "/repositories/{id}/import", tag = "git-repositories",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = GitImportOut), (status = 400), (status = 403), (status = 404)), security(("bearer" = [])))]
async fn import_issues(
    State(s): State<AppState>,
    user: AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<GitImportOut>> {
    managed(&s, &user, id).await?;
    let imported = repos::sync::import(&s, id).await?;
    Ok(Json(GitImportOut { imported }))
}

/// A branch, commit, pull request or synced issue that belongs to the issue.
#[derive(Serialize, ToSchema, sqlx::FromRow)]
pub struct DevLinkOut {
    pub id: Uuid,
    /// `branch`, `commit`, `pull_request` or `issue` (the synced counterpart).
    pub kind: String,
    /// The branch's name, the commit's hash or the pull request's number.
    pub external_id: String,
    pub title: String,
    /// Empty if the repository sent no address.
    pub url: String,
    /// Pull requests: `draft`, `open`, `merged` or `closed`. Issues: `open` or `closed`.
    pub state: Option<String>,
    pub author: String,
    pub provider: String,
    pub repo_url: String,
    pub updated_at: DateTime<Utc>,
}

#[utoipa::path(get, operation_id = "getCardDevelopment", path = "/cards/{id}/development", tag = "git-repositories",
    params(("id" = Uuid, Path)),
    responses((status = 200, body = Vec<DevLinkOut>), (status = 404)), security(("bearer" = [])))]
async fn card_development(
    State(s): State<AppState>,
    user: AuthUser,
    Path(card): Path<Uuid>,
) -> ApiResult<Json<Vec<DevLinkOut>>> {
    require_card_role(&s.db, user.id, card, Role::Viewer).await?;
    let rows = sqlx::query_as(
        "SELECT d.id, d.kind, d.external_id, d.title, d.url, d.state, d.author, r.provider, r.repo_url, d.updated_at
           FROM card_dev_links d JOIN repo_connections r ON r.id = d.connection_id
          WHERE d.card_id = $1
         UNION ALL
         SELECT r.id, 'issue', i.remote_id, i.remote_title, i.url,
                CASE WHEN i.closed THEN 'closed' ELSE 'open' END, '', r.provider, r.repo_url, i.updated_at
           FROM card_issue_links i JOIN repo_connections r ON r.id = i.connection_id
          WHERE i.card_id = $1
         ORDER BY updated_at DESC, id LIMIT 200",
    )
    .bind(card)
    .fetch_all(&s.db)
    .await?;
    Ok(Json(rows))
}

/// The webhook of a connected repository. No sign-in: every call is checked against the
/// connection's secret before anything in it is read.
#[utoipa::path(post, operation_id = "gitRepositoryHook", path = "/repo-hooks/{id}", tag = "git-repositories",
    params(("id" = Uuid, Path)), request_body(content = String, content_type = "application/json"),
    responses((status = 200, body = OkOut), (status = 401), (status = 404), (status = 429)))]
async fn repository_hook(
    State(s): State<AppState>,
    ConnectInfo(peer): ConnectInfo<std::net::SocketAddr>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    body: Bytes,
) -> ApiResult<(StatusCode, Json<OkOut>)> {
    let ip = crate::security::client_ip::client_ip(&s.config, &headers, peer);
    if !s.hook_limiter.check(&format!("ip:{ip}")).await
        || !s.hook_limiter.check(&format!("repo:{id}")).await
    {
        return Err(ApiError::TooManyRequests);
    }
    let c: Connection = sqlx::query_as(
        "SELECT r.id, r.list_id, r.provider, r.repo_url, r.secret_enc, r.token_enc, r.sync_issues, r.issue_type,
                r.branch_stage, r.review_stage, r.merged_stage
           FROM repo_connections r JOIN lists l ON l.id = r.list_id
          WHERE r.id = $1 AND r.enabled AND l.deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(&s.db)
    .await?
    .ok_or(ApiError::NotFound)?;
    let provider = Provider::parse(&c.provider).ok_or(ApiError::NotFound)?;
    let secret = decrypt(key(&s)?, id.as_bytes(), &c.secret_enc)
        .and_then(|v| String::from_utf8(v).ok())
        .ok_or(ApiError::Unauthorized)?;
    let header = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
    if !events::verify(provider, &secret, &body, header) {
        return Err(ApiError::Unauthorized);
    }
    sqlx::query("UPDATE repo_connections SET last_event_at = now() WHERE id = $1")
        .bind(id)
        .execute(&s.db)
        .await?;
    let json: Value = serde_json::from_slice(&body)
        .map_err(|_| bad("the webhook must send JSON (content type application/json)"))?;
    if let Some(event) = events::parse(provider, &json, header) {
        repos::apply(&s, &c, event).await?;
    }
    Ok((StatusCode::OK, Json(OkOut { ok: true })))
}

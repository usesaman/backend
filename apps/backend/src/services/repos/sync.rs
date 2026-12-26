//! Issues and comments, kept in step between a board and the one repository that syncs with it.
//!
//! Both directions go through snapshots (`card_issue_links`): a change that equals what that side
//! held last time is our own echo and is dropped. A connection's changes are made one at a time, so
//! an issue created by either side is linked before the other side hears of it.

use std::{
    collections::HashMap,
    sync::{Arc, LazyLock, Mutex, PoisonError},
};

use chrono::{DateTime, Utc};
use serde_json::{json, Map, Value};
use sqlx::types::Json as SqlJson;
use uuid::Uuid;

use super::{
    events::{normal, Comment, Issue, Provider},
    remote::Remote,
    token_aad, Connection,
};
use crate::{
    domain::rich,
    error::{ApiError, ApiResult},
    routes::{
        activities::publish_changed,
        cards::{create_card_in_list, set_card_stage, update_card_data, CreateCardBody},
    },
    security::authz::Scope,
    services::{events::Event, integrations::decrypt},
    state::AppState,
};

const COLS: &str = "r.id, r.list_id, r.provider, r.repo_url, r.secret_enc, r.token_enc, r.sync_issues, r.issue_type, r.branch_stage, r.review_stage, r.merged_stage";

#[derive(sqlx::FromRow)]
struct LinkRow {
    card_id: Uuid,
    remote_id: String,
    remote_title: String,
    remote_body: String,
    local_title: String,
    local_body: String,
    closed: bool,
    remote_updated_at: Option<DateTime<Utc>>,
}

const LINK_COLS: &str = "card_id, remote_id, remote_title, remote_body, local_title, local_body, closed, remote_updated_at";

type Lock = (
    tokio::sync::OwnedMutexGuard<()>,
    sqlx::Transaction<'static, sqlx::Postgres>,
);

/// One change of a connection's issues at a time, across instances. Held until dropped.
///
/// Waiting happens in process first: waiters on the database lock would each hold a pool
/// connection, and with enough of them the holder could not get one to finish.
async fn lock(s: &AppState, id: Uuid) -> ApiResult<Lock> {
    static LOCAL: LazyLock<Mutex<HashMap<Uuid, Arc<tokio::sync::Mutex<()>>>>> =
        LazyLock::new(Mutex::default);
    // The map's own guard ends with this statement: it must not live across the wait.
    let own = Arc::clone(
        LOCAL
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(id)
            .or_default(),
    );
    let local = own.lock_owned().await;
    let mut tx = s.db.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    Ok((local, tx))
}

async fn note_error(s: &AppState, id: Uuid, what: &str) {
    tracing::warn!(connection = %id, "repository sync: {what}");
    let _ = sqlx::query("UPDATE repo_connections SET last_error = $2 WHERE id = $1")
        .bind(id)
        .bind(what.chars().take(300).collect::<String>())
        .execute(&s.db)
        .await;
}

fn remote<'a>(s: &'a AppState, c: &Connection) -> Result<Remote<'a>, String> {
    let provider = Provider::parse(&c.provider).ok_or("unknown provider")?;
    let token = s
        .config
        .encryption_key
        .as_ref()
        .zip(c.token_enc.as_deref())
        .and_then(|(key, sealed)| decrypt(key, &token_aad(c.id), sealed))
        .and_then(|v| String::from_utf8(v).ok())
        .ok_or("the access token cannot be read; enter it again")?;
    Remote::new(s, provider, &c.repo_url, token, &c.issue_type)
}

async fn scope_of(s: &AppState, list: Uuid) -> ApiResult<Scope> {
    let (project_id, workspace_id): (Uuid, Uuid) = sqlx::query_as(
        "SELECT w.project_id, w.id FROM lists l JOIN workspaces w ON w.id = l.workspace_id WHERE l.id = $1",
    )
    .bind(list)
    .fetch_one(&s.db)
    .await?;
    Ok(Scope {
        project_id,
        workspace_id,
    })
}

/// A card as issue sync sees it.
struct Local {
    title: String,
    body: String,
    closed: bool,
    title_slug: String,
}

async fn local(s: &AppState, card: Uuid, list: Uuid) -> ApiResult<Option<Local>> {
    let row: Option<(SqlJson<Value>, bool, Option<String>)> = sqlx::query_as(
        "SELECT c.data, st.is_completed,
                (SELECT f.slug FROM fields f WHERE (f.card_type_id = c.card_type_id OR f.card_type_id IS NULL)
                    AND f.is_title AND f.deleted_at IS NULL ORDER BY f.card_type_id NULLS LAST LIMIT 1)
           FROM cards c
           JOIN card_lists cl ON cl.card_id = c.id AND cl.list_id = $2
           JOIN list_stages st ON st.id = cl.list_stage_id
          WHERE c.id = $1 AND c.deleted_at IS NULL",
    )
    .bind(card)
    .bind(list)
    .fetch_optional(&s.db)
    .await?;
    Ok(row.map(|(SqlJson(data), closed, slug)| {
        let title_slug = slug.unwrap_or_else(|| "title".to_owned());
        Local {
            title: data[&title_slug].as_str().unwrap_or_default().to_owned(),
            body: normal(&rich::to_markdown(&data["description"])),
            closed,
            title_slug,
        }
    }))
}

fn document(text: &str) -> Value {
    rich::from_markdown(text).unwrap_or_else(|_| rich::from_plain_text(text, 50_000))
}

async fn link_by_remote(s: &AppState, c: Uuid, remote_id: &str) -> ApiResult<Option<LinkRow>> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {LINK_COLS} FROM card_issue_links WHERE connection_id = $1 AND remote_id = $2"
    )))
    .bind(c)
    .bind(remote_id)
    .fetch_optional(&s.db)
    .await?)
}

async fn save_link(
    s: &AppState,
    c: Uuid,
    card: Uuid,
    issue: &Issue,
    local: &Local,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO card_issue_links (connection_id, card_id, remote_id, url, remote_title, remote_body, local_title, local_body, closed, remote_updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (connection_id, remote_id) DO UPDATE SET
            url = CASE WHEN EXCLUDED.url = '' THEN card_issue_links.url ELSE EXCLUDED.url END,
            remote_title = EXCLUDED.remote_title, remote_body = EXCLUDED.remote_body,
            local_title = EXCLUDED.local_title, local_body = EXCLUDED.local_body, closed = EXCLUDED.closed,
            remote_updated_at = COALESCE(EXCLUDED.remote_updated_at, card_issue_links.remote_updated_at), updated_at = now()",
    )
    .bind(c)
    .bind(card)
    .bind(&issue.id)
    .bind(&issue.url)
    .bind(&issue.title)
    .bind(&issue.body)
    .bind(&local.title)
    .bind(&local.body)
    .bind(issue.closed)
    .bind(issue.updated_at)
    .execute(&s.db)
    .await?;
    Ok(())
}

/// Puts the card into the first stage that matches, unless it is in such a stage already.
async fn set_closed(s: &AppState, c: &Connection, scope: &Scope, card: Uuid, closed: bool) {
    let stage: Result<Option<(Uuid,)>, _> = sqlx::query_as(
        "SELECT id FROM list_stages WHERE list_id = $1 AND is_completed = $2 ORDER BY sort_order LIMIT 1",
    )
    .bind(c.list_id)
    .bind(closed)
    .fetch_optional(&s.db)
    .await;
    if let Ok(Some((stage,))) = stage {
        if let Err(e) = set_card_stage(s, card, c.list_id, scope, stage, None, None, 0).await {
            note_error(s, c.id, &e.to_string()).await;
        }
    }
}

/// Makes the card for an issue that exists in the repository only. The caller holds the lock.
async fn adopt(s: &AppState, c: &Connection, scope: &Scope, mut issue: Issue) -> ApiResult<()> {
    let slug: Option<(String,)> = sqlx::query_as(
        "SELECT f.slug FROM lists l JOIN fields f ON (f.card_type_id = l.default_card_type_id OR (f.card_type_id IS NULL AND f.workspace_id = l.workspace_id))
          WHERE l.id = $1 AND f.is_title AND f.deleted_at IS NULL ORDER BY f.card_type_id NULLS LAST LIMIT 1",
    )
    .bind(c.list_id)
    .fetch_optional(&s.db)
    .await?;
    let title_slug = slug.map_or_else(|| "title".to_owned(), |s| s.0);
    let title: String = issue.title.chars().take(255).collect();
    let mut data = Map::new();
    data.insert(title_slug, json!(title));
    if !issue.body.is_empty() {
        data.insert("description".into(), document(&issue.body));
    }
    let body = CreateCardBody {
        data,
        card_type_id: None,
        stage_id: None,
        parent_id: None,
    };
    let card = create_card_in_list(s, c.list_id, scope, body, None, true, 0).await?;
    if issue.url.is_empty() && c.provider == "azure_devops" {
        if let Ok(r) = remote(s, c) {
            issue.url = r.work_item_url(&issue.id);
        }
    }
    if issue.closed {
        set_closed(s, c, scope, card.id, true).await;
    }
    if let Some(now) = local(s, card.id, c.list_id).await? {
        save_link(s, c.id, card.id, &issue, &now).await?;
    }
    Ok(())
}

/// The repository reports an issue.
pub async fn issue_changed(s: &AppState, c: &Connection, issue: Issue) -> ApiResult<()> {
    if !c.sync_issues || issue.id.is_empty() || issue.title.is_empty() {
        return Ok(());
    }
    // Azure DevOps reports every kind of work item of the project.
    let wanted = if c.issue_type.is_empty() {
        "Issue"
    } else {
        &c.issue_type
    };
    if !issue.kind.is_empty() && !issue.kind.eq_ignore_ascii_case(wanted) {
        return Ok(());
    }
    let _guard = lock(s, c.id).await?;
    let scope = scope_of(s, c.list_id).await?;
    let Some(link) = link_by_remote(s, c.id, &issue.id).await? else {
        // Older issues are brought over by the import, not by being edited.
        if issue.opened {
            let number = issue.id.clone();
            if let Err(e) = adopt(s, c, &scope, issue).await {
                note_error(s, c.id, &format!("issue {number}: {e}")).await;
            }
        }
        return Ok(());
    };
    let older = matches!((link.remote_updated_at, issue.updated_at), (Some(a), Some(b)) if b < a);
    let text_changed = issue.title != link.remote_title || issue.body != link.remote_body;
    let state_changed = issue.closed != link.closed;
    if older || !(text_changed || state_changed) {
        return Ok(());
    }
    let Some(before) = local(s, link.card_id, c.list_id).await? else {
        return Ok(());
    };
    // The snapshot is written first: the events of our own writes must find it in place.
    let title: String = issue.title.chars().take(255).collect();
    let after = Local {
        title: if text_changed {
            title.clone()
        } else {
            before.title.clone()
        },
        body: if issue.body != link.remote_body {
            normal(&rich::to_markdown(&document(&issue.body)))
        } else {
            before.body.clone()
        },
        closed: issue.closed,
        title_slug: before.title_slug.clone(),
    };
    save_link(s, c.id, link.card_id, &issue, &after).await?;
    if text_changed {
        let mut patch = Map::new();
        patch.insert(before.title_slug.clone(), json!(title));
        // A description the repository did not touch keeps its formatting here.
        if issue.body != link.remote_body {
            patch.insert("description".into(), document(&issue.body));
        }
        update_card_data(s, link.card_id, &scope, patch, None, true, 0).await?;
    }
    if state_changed && before.closed != issue.closed {
        set_closed(s, c, &scope, link.card_id, issue.closed).await;
    }
    publish_changed(s, link.card_id);
    Ok(())
}

/// The repository reports a new comment.
pub async fn comment_added(s: &AppState, c: &Connection, comment: Comment) -> ApiResult<()> {
    if !c.sync_issues || comment.text.is_empty() || comment.id.is_empty() {
        return Ok(());
    }
    let _guard = lock(s, c.id).await?;
    let Some(link) = link_by_remote(s, c.id, &comment.issue_id).await? else {
        return Ok(());
    };
    // Ours coming back, or a repeated delivery. Azure DevOps names no comment id, so there the
    // text of one we posted is what gives it away.
    let (known,): (bool,) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM card_issue_comments WHERE connection_id = $1
            AND (remote_id = $2 OR ($3 AND card_id = $4 AND remote_text = $5)))",
    )
    .bind(c.id)
    .bind(&comment.id)
    .bind(c.provider == "azure_devops")
    .bind(link.card_id)
    .bind(&comment.text)
    .fetch_one(&s.db)
    .await?;
    if known {
        return Ok(());
    }
    let text = format!(
        "**{}**:\n\n{}",
        comment.author.replace('*', ""),
        comment.text
    );
    let activity = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO card_activities (id, card_id, type, content, created_by_type) VALUES ($1,$2,'comment',$3,'system')",
    )
    .bind(activity)
    .bind(link.card_id)
    .bind(SqlJson(json!({"content": document(&text)})))
    .execute(&s.db)
    .await?;
    sqlx::query(
        "INSERT INTO card_issue_comments (connection_id, remote_id, activity_id, card_id, remote_text) VALUES ($1,$2,$3,$4,$5)",
    )
    .bind(c.id)
    .bind(&comment.id)
    .bind(activity)
    .bind(link.card_id)
    .bind(&comment.text)
    .execute(&s.db)
    .await?;
    publish_changed(s, link.card_id);
    Ok(())
}

/// The connection that syncs the issues of one of the card's boards.
async fn connection_of(s: &AppState, card: Uuid) -> ApiResult<Option<Connection>> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLS} FROM repo_connections r
           JOIN card_lists cl ON cl.list_id = r.list_id AND cl.card_id = $1
           JOIN lists l ON l.id = r.list_id AND l.deleted_at IS NULL
          WHERE r.sync_issues AND r.enabled ORDER BY r.created_at LIMIT 1"
    )))
    .bind(card)
    .fetch_optional(&s.db)
    .await?)
}

/// Sends what changed on the card to the repository. `create`: the card is new.
async fn push_card(s: &AppState, card: Uuid, create: bool) -> ApiResult<()> {
    let Some(c) = connection_of(s, card).await? else {
        return Ok(());
    };
    let _guard = lock(s, c.id).await?;
    let link: Option<LinkRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {LINK_COLS} FROM card_issue_links WHERE connection_id = $1 AND card_id = $2"
    )))
    .bind(c.id)
    .bind(card)
    .fetch_optional(&s.db)
    .await?;
    let Some(now) = local(s, card, c.list_id).await? else {
        return Ok(());
    };
    let api = match remote(s, &c) {
        Ok(api) => api,
        Err(e) => {
            note_error(s, c.id, &e).await;
            return Ok(());
        }
    };
    let sent = match &link {
        None if create && !now.title.is_empty() => api.create(&now.title, &now.body).await,
        None => return Ok(()),
        Some(link) => {
            let text = (now.title != link.local_title || now.body != link.local_body)
                .then_some((now.title.as_str(), now.body.as_str()));
            let closed = (now.closed != link.closed).then_some(now.closed);
            if text.is_none() && closed.is_none() {
                return Ok(());
            }
            api.update(&link.remote_id, text, closed).await
        }
    };
    match sent {
        Ok(mut issue) => {
            // A new issue is open even if its card is not; the next change closes it.
            if link.is_none() && now.closed {
                match api.update(&issue.id, None, Some(true)).await {
                    Ok(closed) => issue = closed,
                    Err(e) => note_error(s, c.id, &e).await,
                }
            }
            save_link(s, c.id, card, &issue, &now).await?;
        }
        Err(e) => note_error(s, c.id, &e).await,
    }
    Ok(())
}

async fn push_comment(s: &AppState, card: Uuid, activity: Uuid) -> ApiResult<()> {
    let Some(c) = connection_of(s, card).await? else {
        return Ok(());
    };
    let _guard = lock(s, c.id).await?;
    let row: Option<(String, SqlJson<Value>, String)> = sqlx::query_as(
        "SELECT i.remote_id, a.content, COALESCE(NULLIF(trim(concat(u.first_name, ' ', u.last_name)), ''), 'Saman')
           FROM card_issue_links i
           JOIN card_activities a ON a.card_id = i.card_id AND a.id = $3 AND a.type = 'comment'
           LEFT JOIN users u ON u.id = a.created_by
          WHERE i.connection_id = $1 AND i.card_id = $2
            AND NOT EXISTS (SELECT 1 FROM card_issue_comments m WHERE m.activity_id = a.id)",
    )
    .bind(c.id)
    .bind(card)
    .bind(activity)
    .fetch_optional(&s.db)
    .await?;
    let Some((issue, SqlJson(content), author)) = row else {
        return Ok(());
    };
    // Notes to colleagues on a service request stay here.
    if content["public"].as_bool() == Some(false) {
        return Ok(());
    }
    let text = normal(&rich::to_markdown(&content["content"]));
    if text.is_empty() {
        return Ok(());
    }
    let sent = match remote(s, &c) {
        Ok(api) => {
            api.comment(&issue, &format!("**{author}**:\n\n{text}"))
                .await
        }
        Err(e) => Err(e),
    };
    match sent {
        Ok((id, remote_text)) => {
            let remote_text = if c.provider == "azure_devops" {
                super::events::html_to_text(&super::remote::text_to_html(&remote_text))
            } else {
                remote_text
            };
            sqlx::query(
                "INSERT INTO card_issue_comments (connection_id, remote_id, activity_id, card_id, remote_text)
                 VALUES ($1,$2,$3,$4,$5) ON CONFLICT (connection_id, remote_id) DO NOTHING",
            )
            .bind(c.id)
            .bind(id)
            .bind(activity)
            .bind(card)
            .bind(remote_text)
            .execute(&s.db)
            .await?;
        }
        Err(e) => note_error(s, c.id, &e).await,
    }
    Ok(())
}

pub async fn handle_event(s: &AppState, event: &Event) -> ApiResult<()> {
    match event {
        Event::CardCreated { card_id, .. } => push_card(s, *card_id, true).await,
        Event::FieldUpdated { card_id, .. } | Event::StageUpdated { card_id, .. } => {
            push_card(s, *card_id, false).await
        }
        Event::CommentCreated {
            card_id,
            activity_id,
            ..
        } => push_comment(s, *card_id, *activity_id).await,
        Event::CardChanged { .. } => Ok(()),
    }
}

/// Brings the repository's open issues onto the board; those already linked are left alone.
pub async fn import(s: &AppState, id: Uuid) -> ApiResult<u32> {
    let c: Connection = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLS} FROM repo_connections r WHERE r.id = $1 AND r.sync_issues"
    )))
    .bind(id)
    .fetch_optional(&s.db)
    .await?
    .ok_or_else(|| ApiError::BadRequest("turn on issue sync first".into()))?;
    let api = remote(s, &c).map_err(ApiError::BadRequest)?;
    let issues = api.open_issues().await.map_err(ApiError::BadRequest)?;
    let scope = scope_of(s, c.list_id).await?;
    let mut imported = 0;
    for issue in issues {
        if issue.id.is_empty() || issue.title.is_empty() {
            continue;
        }
        let _guard = lock(s, c.id).await?;
        if link_by_remote(s, c.id, &issue.id).await?.is_none() {
            adopt(s, &c, &scope, issue).await?;
            imported += 1;
        }
    }
    Ok(imported)
}

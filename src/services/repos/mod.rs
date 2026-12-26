//! Applies what a connected repository reports: links branches, commits and pull requests to the
//! issues they name and, if the connection says so, moves those issues on.
//!
//! A connection belongs to one board and only ever touches issues on that board, whatever a commit
//! message names. Deliveries repeat and arrive out of order, so everything here is an upsert, and an
//! issue only moves when something about it actually changed.

pub mod events;
mod remote;
pub mod sync;

use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::{
    error::ApiResult,
    routes::{activities::publish_changed, cards::set_card_stage},
    security::authz::Scope,
    state::AppState,
};
use events::{issue_numbers, PrState, RepoEvent};

#[derive(sqlx::FromRow)]
pub struct Connection {
    pub id: Uuid,
    pub list_id: Uuid,
    pub provider: String,
    pub repo_url: String,
    pub secret_enc: Vec<u8>,
    pub token_enc: Option<Vec<u8>>,
    pub sync_issues: bool,
    pub issue_type: String,
    pub branch_stage: Option<Uuid>,
    pub review_stage: Option<Uuid>,
    pub merged_stage: Option<Uuid>,
}

/// What the token is bound to, so it cannot be swapped with the webhook secret.
pub fn token_aad(id: Uuid) -> Vec<u8> {
    [id.as_bytes().as_slice(), b"token"].concat()
}

/// An issue of the connection's board.
struct Target {
    id: Uuid,
    number: i32,
    completed: bool,
}

struct Link<'a> {
    kind: &'static str,
    external_id: &'a str,
    title: &'a str,
    url: &'a str,
    state: Option<PrState>,
    author: &'a str,
    updated_at: Option<DateTime<Utc>>,
}

#[derive(PartialEq)]
enum Saved {
    /// Not seen before.
    New,
    /// The pull request's state changed.
    Changed,
    /// A repeat, or older than what is already known.
    Same,
}

async fn targets(s: &AppState, c: &Connection, texts: &[&str]) -> ApiResult<(Scope, Vec<Target>)> {
    let (project_id, workspace_id, prefix): (Uuid, Uuid, String) = sqlx::query_as(
        "SELECT w.project_id, w.id, w.key_prefix FROM lists l JOIN workspaces w ON w.id = l.workspace_id
          WHERE l.id = $1 AND l.deleted_at IS NULL",
    )
    .bind(c.list_id)
    .fetch_one(&s.db)
    .await?;
    let mut numbers = Vec::new();
    for t in texts {
        for n in issue_numbers(&prefix, t) {
            if !numbers.contains(&n) && numbers.len() < 50 {
                numbers.push(n);
            }
        }
    }
    let rows: Vec<(Uuid, i32, bool)> = sqlx::query_as(
        "SELECT c.id, c.number, st.is_completed FROM cards c
           JOIN card_lists cl ON cl.card_id = c.id AND cl.list_id = $1
           JOIN list_stages st ON st.id = cl.list_stage_id
          WHERE c.number = ANY($2) AND c.deleted_at IS NULL",
    )
    .bind(c.list_id)
    .bind(&numbers)
    .fetch_all(&s.db)
    .await?;
    let found = rows
        .into_iter()
        .map(|(id, number, completed)| Target {
            id,
            number,
            completed,
        })
        .collect();
    Ok((
        Scope {
            project_id,
            workspace_id,
        },
        found,
    ))
}

async fn save(s: &AppState, c: &Connection, card: Uuid, l: Link<'_>) -> ApiResult<Saved> {
    let state = l.state.map(PrState::as_str);
    let mut tx = s.db.begin().await?;
    let inserted = sqlx::query(
        "INSERT INTO card_dev_links (id, card_id, connection_id, kind, external_id, title, url, state, author, remote_updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (connection_id, card_id, kind, external_id) DO NOTHING",
    )
    .bind(Uuid::new_v4())
    .bind(card)
    .bind(c.id)
    .bind(l.kind)
    .bind(l.external_id)
    .bind(l.title)
    .bind(l.url)
    .bind(state)
    .bind(l.author)
    .bind(l.updated_at)
    .execute(&mut *tx)
    .await?
    .rows_affected()
        == 1;
    if inserted {
        tx.commit().await?;
        return Ok(Saved::New);
    }
    let (before, seen): (Option<String>, Option<DateTime<Utc>>) = sqlx::query_as(
        "SELECT state, remote_updated_at FROM card_dev_links
          WHERE connection_id = $1 AND card_id = $2 AND kind = $3 AND external_id = $4 FOR UPDATE",
    )
    .bind(c.id)
    .bind(card)
    .bind(l.kind)
    .bind(l.external_id)
    .fetch_one(&mut *tx)
    .await?;
    let older = matches!((seen, l.updated_at), (Some(a), Some(b)) if b < a);
    // A merge is final: nothing that arrives later reopens it.
    if older || (before.as_deref() == Some("merged") && state != Some("merged")) {
        return Ok(Saved::Same);
    }
    sqlx::query(
        "UPDATE card_dev_links SET title = $5, url = $6, state = $7, remote_updated_at = COALESCE($8, remote_updated_at), updated_at = now()
          WHERE connection_id = $1 AND card_id = $2 AND kind = $3 AND external_id = $4",
    )
    .bind(c.id)
    .bind(card)
    .bind(l.kind)
    .bind(l.external_id)
    .bind(l.title)
    .bind(l.url)
    .bind(state)
    .bind(l.updated_at)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(if before.as_deref() == state {
        Saved::Same
    } else {
        Saved::Changed
    })
}

/// Moves the issue; what stands in the way (the board's workflow) is noted on the connection.
async fn move_to(s: &AppState, c: &Connection, scope: &Scope, card: &Target, stage: Option<Uuid>) {
    let Some(stage) = stage else { return };
    if let Err(e) = set_card_stage(s, card.id, c.list_id, scope, stage, None, None, 0).await {
        tracing::warn!(connection = %c.id, card = %card.id, "repository could not move the issue: {e}");
        let _ = sqlx::query("UPDATE repo_connections SET last_error = $2 WHERE id = $1")
            .bind(c.id)
            .bind(format!("issue {}: {e}", card.number))
            .execute(&s.db)
            .await;
    }
}

pub async fn apply(s: &AppState, c: &Connection, event: RepoEvent) -> ApiResult<()> {
    match event {
        RepoEvent::Issue(issue) => sync::issue_changed(s, c, issue).await?,
        RepoEvent::Comment(comment) => sync::comment_added(s, c, comment).await?,
        RepoEvent::Push {
            branch,
            url,
            commits,
        } => {
            let mut texts: Vec<&str> = vec![&branch];
            texts.extend(commits.iter().map(|m| m.message.as_str()));
            let (scope, cards) = targets(s, c, &texts).await?;
            let (_, prefix): (Uuid, String) = sqlx::query_as(
                "SELECT w.id, w.key_prefix FROM lists l JOIN workspaces w ON w.id = l.workspace_id WHERE l.id = $1",
            )
            .bind(c.list_id)
            .fetch_one(&s.db)
            .await?;
            for card in &cards {
                let in_branch = issue_numbers(&prefix, &branch).contains(&card.number);
                let mut new_work = false;
                if in_branch {
                    let link = Link {
                        kind: "branch",
                        external_id: &branch,
                        title: &branch,
                        url: &url,
                        state: None,
                        author: "",
                        updated_at: None,
                    };
                    new_work |= save(s, c, card.id, link).await? == Saved::New;
                }
                for m in &commits {
                    if !issue_numbers(&prefix, &m.message).contains(&card.number) {
                        continue;
                    }
                    let link = Link {
                        kind: "commit",
                        external_id: &m.id,
                        title: m.message.lines().next().unwrap_or_default(),
                        url: &m.url,
                        state: None,
                        author: &m.author,
                        updated_at: None,
                    };
                    new_work |= save(s, c, card.id, link).await? == Saved::New;
                }
                if new_work {
                    // More commits do not pull a finished issue back.
                    if !card.completed {
                        move_to(s, c, &scope, card, c.branch_stage).await;
                    }
                    publish_changed(s, card.id);
                }
            }
        }
        RepoEvent::PullRequest {
            number,
            title,
            body,
            branch,
            url,
            author,
            state,
            updated_at,
        } => {
            if number.is_empty() {
                return Ok(());
            }
            let (scope, cards) = targets(s, c, &[&branch, &title, &body]).await?;
            for card in &cards {
                let link = Link {
                    kind: "pull_request",
                    external_id: &number,
                    title: &title,
                    url: &url,
                    state: Some(state),
                    author: &author,
                    updated_at,
                };
                if save(s, c, card.id, link).await? == Saved::Same {
                    continue;
                }
                let stage = match state {
                    PrState::Open => c.review_stage,
                    PrState::Merged => c.merged_stage,
                    PrState::Draft | PrState::Closed => None,
                };
                move_to(s, c, &scope, card, stage).await;
                publish_changed(s, card.id);
            }
        }
    }
    Ok(())
}

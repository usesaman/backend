//! The repositories Saman brings itself. They are listed in `defaults.json` with the fingerprints of their
//! keys, so an installation trusts exactly those keys and nothing else the address might offer. Adding
//! one here is all it takes; `SAMAN_DEFAULT_REPOSITORIES=false` leaves them out.

use serde::Deserialize;

use crate::{services::extensions::repo, state::AppState};

#[derive(Deserialize)]
pub struct DefaultRepository {
    pub url: String,
    pub fingerprints: Vec<String>,
}

pub fn list() -> Vec<DefaultRepository> {
    serde_json::from_str(include_str!("defaults.json")).expect("defaults.json is valid")
}

/// Adds the repositories of `list` that are missing and marks them; the mark of one that left the list
/// is taken away. One that cannot be read now is tried again at the next call.
pub async fn ensure(s: &AppState, list: &[DefaultRepository]) -> Result<(), sqlx::Error> {
    let urls: Vec<&str> = list.iter().map(|d| d.url.as_str()).collect();
    sqlx::query(
        "UPDATE extension_repositories SET builtin = (url = ANY($1)) WHERE builtin <> (url = ANY($1))",
    )
    .bind(&urls)
    .execute(&s.db)
    .await?;
    for d in list {
        let known: Option<(i32,)> =
            sqlx::query_as("SELECT 1 FROM extension_repositories WHERE url = $1")
                .bind(&d.url)
                .fetch_optional(&s.db)
                .await?;
        if known.is_some() {
            continue;
        }
        if let Err(e) = repo::add_builtin(s, &d.url, &d.fingerprints).await {
            tracing::warn!(repository = %d.url, error = %e, "could not add a default app repository");
        }
    }
    Ok(())
}

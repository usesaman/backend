//! saman backend: the HTTP API of the work-management server. See docs/ARCHITECTURE.md for the map.

mod app;
mod cli;
mod config;
mod domain;
mod error;
mod identity;
mod openapi;
mod routes;
mod security;
mod services;
mod state;
mod util;

#[cfg(test)]
mod tests;

use std::time::Duration;

use sqlx::postgres::PgPoolOptions;
use tracing_subscriber::EnvFilter;

use crate::{cli::Command, config::Config, state::AppState};

fn exit_with(message: String) -> ! {
    eprintln!("{message}");
    std::process::exit(2);
}

/// Configuration, OpenID discovery, database and migrations: everything a command needs to run.
async fn start() -> (AppState, services::events::EventReceiver) {
    let mut config =
        Config::from_env().unwrap_or_else(|e| exit_with(format!("configuration error: {e}")));

    // OpenID Connect providers describe themselves; ask once, and refuse to start on a bad answer.
    if let Some(settings) = config.sso.oidc_pending.take() {
        match identity::oidc::discover(&settings).await {
            Ok(provider) => config.sso.oauth.push(provider),
            Err(e) => exit_with(format!(
                "configuration error: OpenID Connect ({}): {e}",
                settings.issuer
            )),
        }
    }

    let db = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&config.database_url)
        .await
        .unwrap_or_else(|e| exit_with(format!("cannot connect to the database: {e}")));
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .unwrap_or_else(|e| exit_with(format!("migrations failed: {e}")));
    domain::data_migrations::run(&db)
        .await
        .unwrap_or_else(|e| exit_with(format!("data migrations failed: {e}")));

    AppState::new(config, db).unwrap_or_else(|e| exit_with(format!("configuration error: {e}")))
}

/// The server was called `work` before: a `WORK_*` variable still counts where no `SAMAN_*` one is set.
fn adopt_old_variables() -> Vec<String> {
    let mut adopted = Vec::new();
    for (name, value) in std::env::vars_os() {
        let Some(rest) = name.to_str().and_then(|n| n.strip_prefix("WORK_")) else {
            continue;
        };
        let new = format!("SAMAN_{rest}");
        if std::env::var_os(&new).is_none() {
            std::env::set_var(&new, value);
            adopted.push(new);
        }
    }
    adopted
}

fn main() {
    // Before the runtime starts its threads: changing the environment is only safe while there is one.
    let adopted = adopt_old_variables();
    serve(adopted);
}

#[tokio::main]
async fn serve(adopted: Vec<String>) {
    let command = Command::from_args(std::env::args().skip(1));
    if let Command::Openapi = command {
        return cli::print_openapi();
    }

    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();
    if !adopted.is_empty() {
        tracing::warn!(variables = ?adopted, "WORK_* variables are deprecated: rename them to SAMAN_*");
    }

    let (state, events) = start().await;
    // One-off commands never start the event worker: they send no notifications and run no automations.
    match command {
        Command::Serve => {
            if state.config.trusted_proxy_hops == 0 {
                tracing::warn!(
                    "SAMAN_TRUSTED_PROXY_HOPS is 0: every request seems to come from the frontend \
                     proxy, so rate limits and lock-outs are shared by all clients"
                );
            }
            app::serve(state, events).await
        }
        Command::MakeAdmin { email } => cli::make_admin(&state, &email).await,
        Command::Backup { out } => cli::backup(&state, out).await,
        Command::Restore { file } => cli::restore(&state, &file).await,
        Command::EncryptFiles => cli::encrypt_files(&state).await,
        Command::MigrateUpstream { dry_run, schema } => {
            cli::migrate_upstream(&state, dry_run, schema).await
        }
        Command::Openapi => unreachable!("handled above"),
    }
}

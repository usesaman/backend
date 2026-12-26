//! Connected Git repositories, end to end. They need a Postgres (`DATABASE_URL`).

use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{body::Body, http::Request, http::StatusCode};
use hmac::{Hmac, KeyInit, Mac};
use serde_json::{json, Value};
use sha2::Sha256;
use sqlx::PgPool;
use tower::ServiceExt;

use crate::tests::harness::Client;

struct World {
    owner: String,
    list: String,
    other_list: String,
    stages: Vec<String>,
    card: String,
    key: String,
}

fn client(db: PgPool) -> Client {
    Client::new_with(db, |c| c.encryption_key = Some([7; 32]))
}

async fn world(c: &Client) -> World {
    let (owner, _, _) = c.register("owner@example.test").await;
    let project = c.first_project(&owner).await;
    let ws = c
        .ok(
            "POST",
            &format!("/projects/{project}/workspaces"),
            &owner,
            Some(json!({"name": "Main"})),
        )
        .await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let space = c
        .ok(
            "POST",
            &format!("/workspaces/{ws}/spaces"),
            &owner,
            Some(json!({"name": "Team"})),
        )
        .await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let mut lists = Vec::new();
    for name in ["Code", "Other"] {
        lists.push(
            c.ok(
                "POST",
                &format!("/spaces/{space}/lists"),
                &owner,
                Some(json!({"name": name})),
            )
            .await,
        );
    }
    let list = lists[0]["id"].as_str().unwrap().to_owned();
    let stages = c.ok("GET", &format!("/lists/{list}"), &owner, None).await["stages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["id"].as_str().unwrap().to_owned())
        .collect();
    let card = c
        .ok(
            "POST",
            &format!("/lists/{list}/cards"),
            &owner,
            Some(json!({"data": {"title": "Login"}})),
        )
        .await;
    World {
        owner,
        other_list: lists[1]["id"].as_str().unwrap().to_owned(),
        list,
        stages,
        key: card["key"].as_str().unwrap().to_owned(),
        card: card["id"].as_str().unwrap().to_owned(),
    }
}

/// Connects a repository; returns (connection id, secret).
async fn connect(
    c: &Client,
    w: &World,
    list: &str,
    provider: &str,
    stages: [Option<&str>; 3],
) -> (String, String) {
    let r = c
        .ok(
            "POST",
            &format!("/lists/{list}/repositories"),
            &w.owner,
            Some(
                json!({"provider": provider, "repo_url": "https://github.com/acme/app",
                "branch_stage": stages[0], "review_stage": stages[1], "merged_stage": stages[2]}),
            ),
        )
        .await;
    (
        r["repository"]["id"].as_str().unwrap().to_owned(),
        r["secret"].as_str().unwrap().to_owned(),
    )
}

async fn hook(c: &Client, id: &str, headers: &[(&str, String)], body: &str) -> StatusCode {
    let mut req = Request::builder()
        .method("POST")
        .uri(format!("/api/v1/repo-hooks/{id}"))
        .header("content-type", "application/json");
    for (k, v) in headers {
        req = req.header(*k, v);
    }
    let mut req = req.body(Body::from(body.to_owned())).unwrap();
    req.extensions_mut().insert(axum::extract::ConnectInfo(
        "127.0.0.1:9999".parse::<std::net::SocketAddr>().unwrap(),
    ));
    c.app.clone().oneshot(req).await.unwrap().status()
}

async fn github(c: &Client, id: &str, secret: &str, event: &str, body: Value) -> StatusCode {
    let body = body.to_string();
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
    mac.update(body.as_bytes());
    let signature = format!("sha256={}", hex::encode(mac.finalize().into_bytes()));
    let headers = [
        ("x-github-event", event.to_owned()),
        ("x-hub-signature-256", signature),
    ];
    hook(c, id, &headers, &body).await
}

fn pull(key: &str, state: &str, merged: bool, at: &str) -> Value {
    json!({"pull_request": {"number": 7, "title": format!("{key}: add login"), "body": "",
        "state": state, "merged": merged, "draft": false, "head": {"ref": "topic"},
        "html_url": "https://github.com/acme/app/pull/7", "user": {"login": "octocat"},
        "updated_at": at}})
}

async fn stage_of(c: &Client, w: &World) -> String {
    let card = c
        .ok("GET", &format!("/cards/{}", w.card), &w.owner, None)
        .await;
    card["lists"][0]["list_stage_id"]
        .as_str()
        .unwrap()
        .to_owned()
}

async fn development(c: &Client, w: &World) -> Vec<Value> {
    c.ok(
        "GET",
        &format!("/cards/{}/development", w.card),
        &w.owner,
        None,
    )
    .await
    .as_array()
    .unwrap()
    .clone()
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs DATABASE_URL"]
async fn pushes_and_pull_requests_show_on_the_issue_and_move_it(db: PgPool) {
    let c = client(db);
    let w = world(&c).await;
    let [_, progress, done] = [&w.stages[0], &w.stages[1], w.stages.last().unwrap()];
    let (id, secret) = connect(
        &c,
        &w,
        &w.list,
        "github",
        [Some(progress), None, Some(done)],
    )
    .await;
    let branch = format!("feature/{}-login", w.key.to_lowercase());
    let push = json!({"ref": format!("refs/heads/{branch}"),
        "repository": {"html_url": "https://github.com/acme/app"},
        "commits": [{"id": "abc123", "message": format!("{} start\n\nmore", w.key),
            "url": "https://github.com/acme/app/commit/abc123", "author": {"name": "Ada"}}]});

    assert_eq!(
        github(&c, &id, "wrong", "push", push.clone()).await,
        StatusCode::UNAUTHORIZED
    );
    assert!(development(&c, &w).await.is_empty());

    assert_eq!(
        github(&c, &id, &secret, "push", push.clone()).await,
        StatusCode::OK
    );
    assert_eq!(&stage_of(&c, &w).await, progress);
    let links = development(&c, &w).await;
    assert_eq!(links.len(), 2, "{links:?}");

    // The same delivery again: nothing new, and an issue moved back by hand stays there.
    c.ok(
        "PUT",
        &format!("/cards/{}/lists/{}", w.card, w.list),
        &w.owner,
        Some(json!({"stage_id": w.stages[0]})),
    )
    .await;
    assert_eq!(github(&c, &id, &secret, "push", push).await, StatusCode::OK);
    assert_eq!(development(&c, &w).await.len(), 2);
    assert_eq!(stage_of(&c, &w).await, w.stages[0]);

    let merged = pull(&w.key, "closed", true, "2026-01-02T00:00:00Z");
    assert_eq!(
        github(&c, &id, &secret, "pull_request", merged).await,
        StatusCode::OK
    );
    assert_eq!(&stage_of(&c, &w).await, done);

    // A late "opened" arrives after the merge and changes nothing.
    let opened = pull(&w.key, "open", false, "2026-01-01T00:00:00Z");
    assert_eq!(
        github(&c, &id, &secret, "pull_request", opened).await,
        StatusCode::OK
    );
    assert_eq!(&stage_of(&c, &w).await, done);
    let links = development(&c, &w).await;
    let pr = links.iter().find(|l| l["kind"] == "pull_request").unwrap();
    assert_eq!(pr["state"], "merged");

    // Removing the connection takes its links along.
    c.ok("DELETE", &format!("/repositories/{id}"), &w.owner, None)
        .await;
    assert!(development(&c, &w).await.is_empty());
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs DATABASE_URL"]
async fn a_repository_reaches_only_its_own_board_and_only_admins_manage_it(db: PgPool) {
    let c = client(db);
    let w = world(&c).await;
    let (id, secret) = connect(&c, &w, &w.other_list, "github", [None, None, None]).await;
    let opened = pull(&w.key, "open", false, "2026-01-01T00:00:00Z");
    assert_eq!(
        github(&c, &id, &secret, "pull_request", opened).await,
        StatusCode::OK
    );
    assert!(development(&c, &w).await.is_empty());

    let (stranger, _, _) = c.register("stranger@example.test").await;
    let (st, _) = c
        .api(
            "GET",
            &format!("/lists/{}/repositories", w.list),
            &stranger,
            None,
        )
        .await;
    assert_eq!(st, StatusCode::NOT_FOUND);
    let (st, _) = c
        .api("DELETE", &format!("/repositories/{id}"), &stranger, None)
        .await;
    assert_eq!(st, StatusCode::NOT_FOUND);
    let (st, _) = c
        .api(
            "GET",
            &format!("/cards/{}/development", w.card),
            &stranger,
            None,
        )
        .await;
    assert_eq!(st, StatusCode::NOT_FOUND);

    // A stage of another board cannot be a target.
    let (st, _) = c
        .api("POST", &format!("/lists/{}/repositories", w.other_list), &w.owner,
            Some(json!({"provider": "github", "repo_url": "https://github.com/acme/app", "merged_stage": w.stages[0]})))
        .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    // The secret is never listed.
    let listed = c
        .ok(
            "GET",
            &format!("/lists/{}/repositories", w.other_list),
            &w.owner,
            None,
        )
        .await;
    assert!(!listed.to_string().contains(&secret));
}

/// A stand-in for GitHub's API: records what it is asked and answers like it.
#[derive(Clone, Default)]
struct Mock(Arc<Mutex<Vec<(String, String, Value)>>>);

impl Mock {
    async fn start() -> (Mock, String) {
        let mock = Mock::default();
        let seen = mock.clone();
        let app = axum::Router::new().fallback(move |req: Request<Body>| {
            let seen = seen.clone();
            async move {
                let method = req.method().to_string();
                let path = req.uri().path().to_owned();
                assert_eq!(req.headers()["authorization"], "Bearer tok3n");
                let bytes = axum::body::to_bytes(req.into_body(), 1 << 20).await.unwrap();
                let body: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
                seen.0.lock().unwrap().push((method.clone(), path.clone(), body.clone()));
                let answer = match (method.as_str(), path.as_str()) {
                    ("GET", p) if p.ends_with("/issues") => {
                        let first = seen.count("GET", "/issues") == 1;
                        json!(if first {
                            vec![issue(3, "Imported", "from the list", "open"),
                                 json!({"number": 4, "title": "a pull request", "state": "open", "pull_request": {}})]
                        } else {
                            vec![]
                        })
                    }
                    ("POST", p) if p.ends_with("/comments") => json!({"id": 900}),
                    (_, p) => {
                        let number = p.rsplit('/').next().and_then(|n| n.parse().ok()).unwrap_or(1);
                        issue(
                            number,
                            body["title"].as_str().unwrap_or("Login"),
                            body["body"].as_str().unwrap_or(""),
                            body["state"].as_str().unwrap_or("open"),
                        )
                    }
                };
                axum::Json(answer)
            }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/acme/app", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (mock, url)
    }

    fn requests(&self) -> Vec<(String, String, Value)> {
        self.0.lock().unwrap().clone()
    }

    fn count(&self, method: &str, suffix: &str) -> usize {
        self.requests()
            .iter()
            .filter(|r| r.0 == method && r.1.ends_with(suffix))
            .count()
    }

    /// Outgoing calls are made by the event worker: wait for the next one that matches.
    async fn wait(&self, method: &str, suffix: &str, n: usize) -> Value {
        for _ in 0..200 {
            let hits: Vec<_> = self
                .requests()
                .into_iter()
                .filter(|r| r.0 == method && r.1.ends_with(suffix))
                .collect();
            if hits.len() >= n {
                return hits[n - 1].2.clone();
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        panic!("no {method} {suffix}: {:?}", self.requests());
    }
}

fn issue(number: i64, title: &str, body: &str, state: &str) -> Value {
    json!({"number": number, "title": title, "body": body, "state": state,
        "html_url": format!("https://github.com/acme/app/issues/{number}")})
}

/// Lets the event worker finish what it may still be doing.
async fn settle() {
    tokio::time::sleep(Duration::from_millis(400)).await;
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs DATABASE_URL"]
async fn issues_and_comments_go_both_ways_without_echoes(db: PgPool) {
    let c = Client::new_with(db, |c| {
        c.encryption_key = Some([7; 32]);
        c.webhook_allow_private = true;
        c.webhook_allow_http = true;
    });
    let w = world(&c).await;
    let (mock, url) = Mock::start().await;
    // The first card's event must be handled before there is a repository to send it to.
    settle().await;
    let made = c
        .ok("POST", &format!("/lists/{}/repositories", w.list), &w.owner,
            Some(json!({"provider": "github", "repo_url": url, "token": "tok3n", "sync_issues": true})))
        .await;
    let id = made["repository"]["id"].as_str().unwrap().to_owned();
    let secret = made["secret"].as_str().unwrap().to_owned();
    assert!(!made.to_string().contains("tok3n"));

    // A new issue in Saman appears in the repository.
    let card = c
        .ok(
            "POST",
            &format!("/lists/{}/cards", w.list),
            &w.owner,
            Some(json!({"data": {"title": "Outgoing"}})),
        )
        .await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_eq!(mock.wait("POST", "/issues", 1).await["title"], "Outgoing");
    settle().await;

    // Its webhook comes back and changes nothing.
    let echo = json!({"action": "opened", "issue": issue(1, "Outgoing", "", "open")});
    assert_eq!(
        github(&c, &id, &secret, "issues", echo).await,
        StatusCode::OK
    );
    let (cards,): (i64,) = sqlx::query_as("SELECT count(*) FROM cards")
        .fetch_one(&c.state.db)
        .await
        .unwrap();
    assert_eq!(cards, 2, "the first card and the new one");

    // Done in Saman closes it there.
    let done = w.stages.last().unwrap();
    c.ok(
        "PUT",
        &format!("/cards/{card}/lists/{}", w.list),
        &w.owner,
        Some(json!({"stage_id": done})),
    )
    .await;
    assert_eq!(
        mock.wait("PATCH", "/issues/1", 1).await,
        json!({"state": "closed"})
    );
    settle().await;

    // Reopened and renamed there arrives here, and is not sent back.
    let edited =
        json!({"action": "reopened", "issue": issue(1, "Renamed there", "new text", "open")});
    assert_eq!(
        github(&c, &id, &secret, "issues", edited).await,
        StatusCode::OK
    );
    settle().await;
    let now = c.ok("GET", &format!("/cards/{card}"), &w.owner, None).await;
    assert_eq!(now["data"]["title"], "Renamed there");
    assert_eq!(now["lists"][0]["list_stage_id"], w.stages[0].as_str());
    assert_eq!(mock.count("PATCH", "/issues/1"), 1);

    // Comments, both ways and once each.
    c.ok(
        "POST",
        &format!("/cards/{card}/activities"),
        &w.owner,
        Some(json!({"type": "comment", "content": {"content": "from Saman"}})),
    )
    .await;
    let sent = mock.wait("POST", "/issues/1/comments", 1).await;
    assert!(
        sent["body"].as_str().unwrap().contains("from Saman"),
        "{sent}"
    );
    settle().await;
    let comment = |cid: i64, text: &str| {
        json!({"action": "created", "issue": {"number": 1},
        "comment": {"id": cid, "body": text, "user": {"login": "octocat"}}})
    };
    for event in [
        comment(900, "echo"),
        comment(901, "from GitHub"),
        comment(901, "from GitHub"),
    ] {
        assert_eq!(
            github(&c, &id, &secret, "issue_comment", event).await,
            StatusCode::OK
        );
    }
    settle().await;
    let activity = c
        .ok("GET", &format!("/cards/{card}/activities"), &w.owner, None)
        .await
        .to_string();
    assert_eq!(activity.matches("from GitHub").count(), 1, "{activity}");
    assert!(!activity.contains("echo"));
    assert_eq!(mock.count("POST", "/issues/1/comments"), 1);

    // An issue opened there becomes a card here, without being created a second time.
    let opened = json!({"action": "opened", "issue": issue(7, "Incoming", "hello", "open")});
    assert_eq!(
        github(&c, &id, &secret, "issues", opened).await,
        StatusCode::OK
    );
    settle().await;
    assert_eq!(mock.count("POST", "/issues"), 1);

    // The import brings the open issues once, and no pull requests.
    let first = c
        .ok(
            "POST",
            &format!("/repositories/{id}/import"),
            &w.owner,
            None,
        )
        .await;
    assert_eq!(first["imported"], 1);
    let again = c
        .ok(
            "POST",
            &format!("/repositories/{id}/import"),
            &w.owner,
            None,
        )
        .await;
    assert_eq!(again["imported"], 0);
    let links = c
        .ok("GET", &format!("/cards/{card}/development"), &w.owner, None)
        .await;
    assert_eq!(links[0]["kind"], "issue");
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "needs DATABASE_URL"]
async fn azure_devops_gitlab_and_plain_git_are_understood(db: PgPool) {
    use base64::Engine;
    let c = client(db);
    let w = world(&c).await;
    let review = &w.stages[1];

    let (id, secret) = connect(&c, &w, &w.list, "azure_devops", [None, Some(review), None]).await;
    let basic = base64::engine::general_purpose::STANDARD.encode(format!("saman:{secret}"));
    let body =
        json!({"eventType": "git.pullrequest.created", "createdDate": "2026-01-01T00:00:00Z",
        "resource": {"status": "active", "pullRequestId": 4, "title": format!("{} azure", w.key),
            "sourceRefName": "refs/heads/topic", "createdBy": {"displayName": "Ada"},
            "repository": {"webUrl": "https://dev.azure.com/o/p/_git/r"}}})
        .to_string();
    let auth = [("authorization", format!("Basic {basic}"))];
    assert_eq!(hook(&c, &id, &auth, &body).await, StatusCode::OK);
    assert_eq!(&stage_of(&c, &w).await, review);

    let (id, secret) = connect(&c, &w, &w.list, "gitlab", [None, None, None]).await;
    let body = json!({"object_kind": "push", "ref": format!("refs/heads/{}", w.key), "after": "1",
        "project": {"web_url": "https://gitlab.com/acme/app"}, "commits": []})
    .to_string();
    assert_eq!(
        hook(&c, &id, &[("x-gitlab-token", secret)], &body).await,
        StatusCode::OK
    );

    let (id, secret) = connect(&c, &w, &w.list, "git", [None, None, None]).await;
    let body = json!({"event": "push", "branch": "main", "commits": [{"id": "f00", "message": format!("closes {}", w.key)}]})
        .to_string();
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
    mac.update(body.as_bytes());
    let signature = format!("sha256={}", hex::encode(mac.finalize().into_bytes()));
    assert_eq!(
        hook(&c, &id, &[("x-saman-signature", signature)], &body).await,
        StatusCode::OK
    );

    let kinds: Vec<String> = development(&c, &w)
        .await
        .iter()
        .map(|l| {
            format!(
                "{}:{}",
                l["provider"].as_str().unwrap(),
                l["kind"].as_str().unwrap()
            )
        })
        .collect();
    for wanted in ["azure_devops:pull_request", "gitlab:branch", "git:commit"] {
        assert!(kinds.iter().any(|k| k == wanted), "{wanted} in {kinds:?}");
    }
}

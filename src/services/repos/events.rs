//! What each Git host sends, checked and turned into one shape. Nothing here touches the database.

use chrono::{DateTime, Utc};
use hmac::{Hmac, KeyInit, Mac};
use serde_json::Value;
use sha2::Sha256;
use subtle::ConstantTimeEq;

/// Commits read from one push; a larger push (an imported history) is cut off.
const MAX_COMMITS: usize = 100;
const MAX_TITLE: usize = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Provider {
    Github,
    AzureDevops,
    Gitlab,
    Gitea,
    Git,
}

impl Provider {
    pub fn parse(s: &str) -> Option<Self> {
        Some(match s {
            "github" => Self::Github,
            "azure_devops" => Self::AzureDevops,
            "gitlab" => Self::Gitlab,
            "gitea" => Self::Gitea,
            "git" => Self::Git,
            _ => return None,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrState {
    Draft,
    Open,
    Merged,
    Closed,
}

impl PrState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Open => "open",
            Self::Merged => "merged",
            Self::Closed => "closed",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Commit {
    pub id: String,
    pub message: String,
    pub url: String,
    pub author: String,
}

/// An issue (Azure DevOps: a work item) as the repository holds it now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Issue {
    pub id: String,
    pub title: String,
    pub body: String,
    pub closed: bool,
    pub url: String,
    pub updated_at: Option<DateTime<Utc>>,
    /// It was just created: only then does it become a new issue in Saman.
    pub opened: bool,
    /// Azure DevOps: the work item type; elsewhere empty.
    pub kind: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Comment {
    pub issue_id: String,
    pub id: String,
    pub text: String,
    pub author: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum RepoEvent {
    Issue(Issue),
    Comment(Comment),
    Push {
        branch: String,
        url: String,
        commits: Vec<Commit>,
    },
    PullRequest {
        number: String,
        title: String,
        body: String,
        branch: String,
        url: String,
        author: String,
        state: PrState,
        updated_at: Option<DateTime<Utc>>,
    },
}

fn hmac_hex(secret: &str, body: &[u8]) -> String {
    let mut mac =
        Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC takes a key of any length");
    mac.update(body);
    hex::encode(mac.finalize().into_bytes())
}

fn same(a: &str, b: &str) -> bool {
    a.as_bytes().ct_eq(b.as_bytes()).into()
}

/// Whether the call really comes from whoever was given the secret. `header` reads a request header.
pub fn verify<'a>(
    provider: Provider,
    secret: &str,
    body: &[u8],
    header: impl Fn(&str) -> Option<&'a str>,
) -> bool {
    let signed = |name: &str, prefix: &str| {
        header(name)
            .and_then(|v| v.strip_prefix(prefix))
            .is_some_and(|v| same(&v.to_ascii_lowercase(), &hmac_hex(secret, body)))
    };
    match provider {
        Provider::Github => signed("x-hub-signature-256", "sha256="),
        Provider::Gitea => {
            signed("x-gitea-signature", "") || signed("x-hub-signature-256", "sha256=")
        }
        Provider::Git => signed("x-saman-signature", "sha256="),
        // GitLab sends the secret itself.
        Provider::Gitlab => header("x-gitlab-token").is_some_and(|v| same(v, secret)),
        // Azure DevOps service hooks cannot sign: the secret is the password of basic authentication.
        Provider::AzureDevops => header("authorization")
            .and_then(|v| v.strip_prefix("Basic "))
            .and_then(|v| {
                use base64::Engine;
                base64::engine::general_purpose::STANDARD.decode(v).ok()
            })
            .and_then(|v| String::from_utf8(v).ok())
            .is_some_and(|v| {
                v.split_once(':')
                    .is_some_and(|(_, password)| same(password, secret))
            }),
    }
}

fn text<'a>(v: &'a Value, path: &str) -> &'a str {
    v.pointer(path).and_then(Value::as_str).unwrap_or_default()
}

fn clip(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

fn first_line(s: &str) -> String {
    clip(s.lines().next().unwrap_or_default().trim(), MAX_TITLE)
}

/// Only web addresses are kept: they are shown as links.
fn web(url: &str) -> String {
    if (url.starts_with("https://") || url.starts_with("http://")) && url.len() <= 1000 {
        url.to_owned()
    } else {
        String::new()
    }
}

fn number(v: &Value, path: &str) -> String {
    v.pointer(path)
        .and_then(Value::as_i64)
        .map(|n| n.to_string())
        .unwrap_or_default()
}

fn time(s: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(s)
        .map(|t| t.with_timezone(&Utc))
        .ok()
        // GitLab: "2013-12-03 17:23:34 UTC".
        .or_else(|| {
            chrono::NaiveDateTime::parse_from_str(s.trim_end_matches(" UTC"), "%Y-%m-%d %H:%M:%S")
                .ok()
                .map(|t| t.and_utc())
        })
}

fn branch_of(reference: &str) -> Option<String> {
    reference
        .strip_prefix("refs/heads/")
        .filter(|b| !b.is_empty() && b.chars().count() <= 255)
        .map(str::to_owned)
}

fn list<'a>(v: &'a Value, path: &str) -> impl Iterator<Item = &'a Value> {
    v.pointer(path)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .take(MAX_COMMITS)
}

/// `None`: an event Saman has no use for (a tag, a deleted branch, a ping).
pub fn parse<'a>(
    provider: Provider,
    body: &Value,
    header: impl Fn(&str) -> Option<&'a str>,
) -> Option<RepoEvent> {
    match provider {
        Provider::Github | Provider::Gitea => {
            let kind = header("x-gitea-event")
                .or_else(|| header("x-github-event"))
                .unwrap_or_default();
            match kind {
                "push" => github_push(body),
                "issues" => github_issue(body),
                "issue_comment" => github_comment(body),
                // Gitea names a few changes of a pull request on their own.
                k if k.starts_with("pull_request") => github_pull_request(body),
                _ => None,
            }
        }
        Provider::Gitlab => match text(body, "/object_kind") {
            "push" => gitlab_push(body),
            "issue" => gitlab_issue(body),
            "note" => gitlab_note(body),
            "merge_request" => gitlab_merge_request(body),
            _ => None,
        },
        Provider::AzureDevops => match text(body, "/eventType") {
            "git.push" => azure_push(body),
            "workitem.created" | "workitem.updated" => azure_work_item(body),
            "workitem.commented" => azure_comment(body),
            k if k.starts_with("git.pullrequest.") => azure_pull_request(body),
            _ => None,
        },
        Provider::Git => match text(body, "/event") {
            "push" => plain_push(body),
            "pull_request" => plain_pull_request(body),
            _ => None,
        },
    }
}

fn commits(body: &Value, path: &str) -> Vec<Commit> {
    list(body, path)
        .map(|c| Commit {
            id: clip(text(c, "/id"), 255),
            message: clip(text(c, "/message"), 10_000),
            url: web(text(c, "/url")),
            author: clip(text(c, "/author/name"), MAX_TITLE),
        })
        .filter(|c| !c.id.is_empty())
        .collect()
}

fn github_push(b: &Value) -> Option<RepoEvent> {
    if b.pointer("/deleted").and_then(Value::as_bool) == Some(true) {
        return None;
    }
    let branch = branch_of(text(b, "/ref"))?;
    let repo = web(text(b, "/repository/html_url"));
    let url = if repo.is_empty() {
        String::new()
    } else {
        format!("{repo}/tree/{branch}")
    };
    Some(RepoEvent::Push {
        url,
        commits: commits(b, "/commits"),
        branch,
    })
}

fn github_pull_request(b: &Value) -> Option<RepoEvent> {
    let p = b.pointer("/pull_request")?;
    let flag = |path| p.pointer(path).and_then(Value::as_bool) == Some(true);
    let state = if flag("/merged") {
        PrState::Merged
    } else if text(p, "/state") == "closed" {
        PrState::Closed
    } else if flag("/draft") {
        PrState::Draft
    } else {
        PrState::Open
    };
    Some(RepoEvent::PullRequest {
        number: number(p, "/number"),
        title: first_line(text(p, "/title")),
        body: clip(text(p, "/body"), 20_000),
        branch: text(p, "/head/ref").to_owned(),
        url: web(text(p, "/html_url")),
        author: clip(text(p, "/user/login"), MAX_TITLE),
        state,
        updated_at: time(text(p, "/updated_at")),
    })
}

fn gitlab_push(b: &Value) -> Option<RepoEvent> {
    // A deleted branch ends at the all-zero commit.
    let after = text(b, "/after");
    if !after.is_empty() && after.bytes().all(|c| c == b'0') {
        return None;
    }
    let branch = branch_of(text(b, "/ref"))?;
    let repo = web(text(b, "/project/web_url"));
    let url = if repo.is_empty() {
        String::new()
    } else {
        format!("{repo}/-/tree/{branch}")
    };
    Some(RepoEvent::Push {
        url,
        commits: commits(b, "/commits"),
        branch,
    })
}

fn gitlab_merge_request(b: &Value) -> Option<RepoEvent> {
    let p = b.pointer("/object_attributes")?;
    let draft = ["/draft", "/work_in_progress"]
        .iter()
        .any(|k| p.pointer(k).and_then(Value::as_bool) == Some(true));
    let state = match text(p, "/state") {
        "merged" => PrState::Merged,
        "closed" => PrState::Closed,
        _ if draft => PrState::Draft,
        _ => PrState::Open,
    };
    Some(RepoEvent::PullRequest {
        number: number(p, "/iid"),
        title: first_line(text(p, "/title")),
        body: clip(text(p, "/description"), 20_000),
        branch: text(p, "/source_branch").to_owned(),
        url: web(text(p, "/url")),
        author: clip(text(b, "/user/name"), MAX_TITLE),
        state,
        updated_at: time(text(p, "/updated_at")),
    })
}

fn azure_repo(resource: &Value) -> String {
    let web_url = web(text(resource, "/repository/webUrl"));
    if web_url.is_empty() {
        web(text(resource, "/repository/remoteUrl"))
    } else {
        web_url
    }
}

fn azure_push(b: &Value) -> Option<RepoEvent> {
    let r = b.pointer("/resource")?;
    let update = r.pointer("/refUpdates/0")?;
    let new = text(update, "/newObjectId");
    if !new.is_empty() && new.bytes().all(|c| c == b'0') {
        return None;
    }
    let branch = branch_of(text(update, "/name"))?;
    let repo = azure_repo(r);
    let commits = list(r, "/commits")
        .map(|c| {
            let id = clip(text(c, "/commitId"), 255);
            // The commit's own `url` is an API address; this is the page.
            let url = if repo.is_empty() {
                String::new()
            } else {
                format!("{repo}/commit/{id}")
            };
            Commit {
                message: clip(text(c, "/comment"), 10_000),
                url,
                author: clip(text(c, "/author/name"), MAX_TITLE),
                id,
            }
        })
        .filter(|c| !c.id.is_empty())
        .collect();
    let url = if repo.is_empty() {
        String::new()
    } else {
        format!("{repo}?version=GB{}", branch.replace('/', "%2F"))
    };
    Some(RepoEvent::Push {
        branch,
        url,
        commits,
    })
}

fn azure_pull_request(b: &Value) -> Option<RepoEvent> {
    let r = b.pointer("/resource")?;
    // The status decides, not the event's name: `git.pullrequest.merged` also reports merge
    // attempts of pull requests that are still open.
    let state = match text(r, "/status") {
        "completed" => PrState::Merged,
        "abandoned" => PrState::Closed,
        "active" if r.pointer("/isDraft").and_then(Value::as_bool) == Some(true) => PrState::Draft,
        "active" => PrState::Open,
        _ => return None,
    };
    let id = number(r, "/pullRequestId");
    let repo = azure_repo(r);
    Some(RepoEvent::PullRequest {
        url: if repo.is_empty() {
            String::new()
        } else {
            format!("{repo}/pullrequest/{id}")
        },
        number: id,
        title: first_line(text(r, "/title")),
        body: clip(text(r, "/description"), 20_000),
        branch: branch_of(text(r, "/sourceRefName")).unwrap_or_default(),
        author: clip(text(r, "/createdBy/displayName"), MAX_TITLE),
        state,
        updated_at: time(text(b, "/createdDate")),
    })
}

fn plain_push(b: &Value) -> Option<RepoEvent> {
    let reference = text(b, "/ref");
    let branch = branch_of(reference)
        .or_else(|| branch_of(&format!("refs/heads/{}", text(b, "/branch"))))?;
    Some(RepoEvent::Push {
        branch,
        url: web(text(b, "/url")),
        commits: commits(b, "/commits"),
    })
}

fn plain_pull_request(b: &Value) -> Option<RepoEvent> {
    let state = match text(b, "/state") {
        "draft" => PrState::Draft,
        "open" => PrState::Open,
        "merged" => PrState::Merged,
        "closed" => PrState::Closed,
        _ => return None,
    };
    let id = number(b, "/number");
    Some(RepoEvent::PullRequest {
        number: if id.is_empty() {
            clip(text(b, "/number"), 100)
        } else {
            id
        },
        title: first_line(text(b, "/title")),
        body: clip(text(b, "/body"), 20_000),
        branch: text(b, "/branch").to_owned(),
        url: web(text(b, "/url")),
        author: clip(text(b, "/author"), MAX_TITLE),
        state,
        updated_at: time(text(b, "/updated_at")),
    })
}

/// Line endings differ between the hosts; snapshots must not.
pub fn normal(s: &str) -> String {
    s.replace("\r\n", "\n").trim().to_owned()
}

/// A number or a text holding one, as text.
pub fn id_at(v: &Value, path: &str) -> String {
    let n = number(v, path);
    if n.is_empty() {
        clip(text(v, path), 100)
    } else {
        n
    }
}

/// An issue of GitHub or Gitea, from a webhook or from their API (same shape).
pub fn github_shaped(i: &Value) -> Issue {
    Issue {
        id: id_at(i, "/number"),
        title: first_line(text(i, "/title")),
        body: clip(&normal(text(i, "/body")), 100_000),
        closed: text(i, "/state") == "closed",
        url: web(text(i, "/html_url")),
        updated_at: time(text(i, "/updated_at")),
        opened: false,
        kind: String::new(),
    }
}

/// An issue of GitLab; the webhook and the API name the address differently.
pub fn gitlab_shaped(i: &Value) -> Issue {
    let url = web(text(i, "/url"));
    Issue {
        id: id_at(i, "/iid"),
        title: first_line(text(i, "/title")),
        body: clip(&normal(text(i, "/description")), 100_000),
        closed: text(i, "/state") == "closed",
        url: if url.is_empty() {
            web(text(i, "/web_url"))
        } else {
            url
        },
        updated_at: time(text(i, "/updated_at")),
        opened: false,
        kind: String::new(),
    }
}

/// Azure DevOps keeps rich text as HTML; this is its text.
pub fn html_to_text(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    while let Some(at) = rest.find('<') {
        out.push_str(&rest[..at]);
        let Some(end) = rest[at..].find('>') else {
            rest = &rest[at..];
            break;
        };
        let tag = rest[at + 1..at + end]
            .trim_start_matches('/')
            .to_ascii_lowercase();
        let name: String = tag
            .chars()
            .take_while(char::is_ascii_alphanumeric)
            .collect();
        let closing = rest[at + 1..].starts_with('/');
        match name.as_str() {
            "br" => out.push('\n'),
            "p" | "div" | "ul" | "ol" | "h1" | "h2" | "h3" | "pre" if closing => {
                out.push_str("\n\n")
            }
            "li" if !closing => out.push_str("- "),
            "li" => out.push('\n'),
            _ => {}
        }
        rest = &rest[at + end + 1..];
    }
    out.push_str(rest);
    let out = out
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    normal(&out)
}

/// An Azure DevOps work item: its id and its fields.
pub fn azure_shaped(id: String, fields: &Value, url: String) -> Issue {
    let field = |name: &str| fields.get(name).and_then(Value::as_str).unwrap_or_default();
    Issue {
        id,
        title: first_line(field("System.Title")),
        body: clip(&html_to_text(field("System.Description")), 100_000),
        closed: matches!(
            field("System.State"),
            "Done" | "Closed" | "Completed" | "Removed"
        ),
        url,
        updated_at: time(field("System.ChangedDate")),
        opened: false,
        kind: field("System.WorkItemType").to_owned(),
    }
}

fn github_issue(b: &Value) -> Option<RepoEvent> {
    let action = text(b, "/action");
    if !matches!(action, "opened" | "edited" | "closed" | "reopened") {
        return None;
    }
    let mut issue = github_shaped(b.pointer("/issue")?);
    issue.opened = action == "opened";
    Some(RepoEvent::Issue(issue))
}

fn github_comment(b: &Value) -> Option<RepoEvent> {
    // Comments on pull requests arrive as the same event.
    let on_pull = b
        .pointer("/issue/pull_request")
        .is_some_and(|p| !p.is_null())
        || b.pointer("/is_pull").and_then(Value::as_bool) == Some(true);
    if text(b, "/action") != "created" || on_pull {
        return None;
    }
    Some(RepoEvent::Comment(Comment {
        issue_id: id_at(b, "/issue/number"),
        id: id_at(b, "/comment/id"),
        text: clip(&normal(text(b, "/comment/body")), 100_000),
        author: clip(text(b, "/comment/user/login"), MAX_TITLE),
    }))
}

fn gitlab_issue(b: &Value) -> Option<RepoEvent> {
    let a = b.pointer("/object_attributes")?;
    let mut issue = gitlab_shaped(a);
    issue.opened = text(a, "/action") == "open";
    Some(RepoEvent::Issue(issue))
}

fn gitlab_note(b: &Value) -> Option<RepoEvent> {
    let a = b.pointer("/object_attributes")?;
    let system = a.pointer("/system").and_then(Value::as_bool) == Some(true);
    let edited = matches!(text(a, "/action"), "update");
    if text(a, "/noteable_type") != "Issue" || system || edited {
        return None;
    }
    Some(RepoEvent::Comment(Comment {
        issue_id: id_at(b, "/issue/iid"),
        id: id_at(a, "/id"),
        text: clip(&normal(text(a, "/note")), 100_000),
        author: clip(text(b, "/user/name"), MAX_TITLE),
    }))
}

fn azure_work_item(b: &Value) -> Option<RepoEvent> {
    let created = text(b, "/eventType") == "workitem.created";
    let r = b.pointer("/resource")?;
    // A creation carries the item itself, an update its new revision.
    let (id, fields) = if created {
        (id_at(r, "/id"), r.pointer("/fields")?)
    } else {
        (id_at(r, "/workItemId"), r.pointer("/revision/fields")?)
    };
    let mut issue = azure_shaped(id, fields, String::new());
    issue.opened = created;
    Some(RepoEvent::Issue(issue))
}

fn azure_comment(b: &Value) -> Option<RepoEvent> {
    let r = b.pointer("/resource")?;
    let fields = r.pointer("/fields")?;
    let field = |name: &str| fields.get(name).and_then(Value::as_str).unwrap_or_default();
    let by = field("System.ChangedBy");
    Some(RepoEvent::Comment(Comment {
        issue_id: id_at(r, "/id"),
        id: format!("rev-{}-{}", id_at(r, "/id"), id_at(r, "/rev")),
        text: clip(&html_to_text(field("System.History")), 100_000),
        // "Ada Lovelace <ada@example.com>": the name only.
        author: clip(by.split(" <").next().unwrap_or_default(), MAX_TITLE),
    }))
}

/// The issue numbers named in `text` as `<prefix>-<number>`, in any case: `DPU-12`, `feature/dpu-12-x`.
pub fn issue_numbers(prefix: &str, text: &str) -> Vec<i32> {
    let hay = text.to_ascii_lowercase();
    let needle = format!("{}-", prefix.to_ascii_lowercase());
    let bytes = hay.as_bytes();
    let mut found = Vec::new();
    for (at, _) in hay.match_indices(&needle) {
        if at > 0 && bytes[at - 1].is_ascii_alphanumeric() {
            continue;
        }
        let rest = &bytes[at + needle.len()..];
        let digits = rest.iter().take_while(|c| c.is_ascii_digit()).count();
        if digits == 0 || rest.get(digits).is_some_and(u8::is_ascii_alphabetic) {
            continue;
        }
        let start = at + needle.len();
        if let Ok(n) = hay[start..start + digits].parse::<i32>() {
            if !found.contains(&n) {
                found.push(n);
            }
        }
        if found.len() == 20 {
            break;
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn keys_are_found_in_branches_and_sentences() {
        assert_eq!(issue_numbers("DPU", "feature/dpu-12-login"), [12]);
        assert_eq!(issue_numbers("DPU", "fix(DPU-3): DPU-3 and DPU-4."), [3, 4]);
        assert_eq!(
            issue_numbers("DPU", "XDPU-1 DPU-2x DPU- DPU 5"),
            [] as [i32; 0]
        );
        assert_eq!(issue_numbers("DPU", "DPU-99999999999"), [] as [i32; 0]);
        assert_eq!(issue_numbers("DPU", "über-DPU-7_done"), [7]);
    }

    #[test]
    fn signatures_are_checked_per_provider() {
        let body = br#"{"a":1}"#;
        let sig = format!("sha256={}", hmac_hex("s3cret", body));
        let with = |name: &'static str, value: String| {
            move |n: &str| (n == name).then(|| value.clone().leak() as &str)
        };
        assert!(verify(
            Provider::Github,
            "s3cret",
            body,
            with("x-hub-signature-256", sig.clone())
        ));
        assert!(!verify(
            Provider::Github,
            "other",
            body,
            with("x-hub-signature-256", sig.clone())
        ));
        assert!(!verify(
            Provider::Github,
            "s3cret",
            b"{}",
            with("x-hub-signature-256", sig)
        ));
        assert!(verify(
            Provider::Gitlab,
            "s3cret",
            body,
            with("x-gitlab-token", "s3cret".into())
        ));
        assert!(!verify(Provider::Gitlab, "s3cret", body, |_| None));
        // "saman:s3cret"
        assert!(verify(
            Provider::AzureDevops,
            "s3cret",
            body,
            with("authorization", "Basic c2FtYW46czNjcmV0".into())
        ));
        assert!(!verify(
            Provider::AzureDevops,
            "nope",
            body,
            with("authorization", "Basic c2FtYW46czNjcmV0".into())
        ));
    }

    #[test]
    fn an_azure_merge_attempt_is_not_a_merge() {
        let event = json!({"eventType": "git.pullrequest.merged", "resource": {
            "status": "active", "pullRequestId": 4, "title": "t",
            "sourceRefName": "refs/heads/dpu-1",
            "repository": {"webUrl": "https://dev.azure.com/o/p/_git/r"}
        }});
        let Some(RepoEvent::PullRequest { state, url, .. }) =
            parse(Provider::AzureDevops, &event, |_| None)
        else {
            panic!("a pull request");
        };
        assert_eq!(state, PrState::Open);
        assert_eq!(url, "https://dev.azure.com/o/p/_git/r/pullrequest/4");
    }

    #[test]
    fn only_web_addresses_become_links() {
        assert_eq!(web("javascript:alert(1)"), "");
        assert_eq!(web("https://example.test/a"), "https://example.test/a");
    }
}

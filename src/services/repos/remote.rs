//! The calls to a repository's API that issue sync needs: create, change, comment, list.
//! Every call goes through the same address check as webhooks.

use base64::Engine;
use serde_json::{json, Value};

use super::events::{self, Issue, Provider};
use crate::{
    security::ssrf::{deliver_sized, Delivery},
    state::AppState,
};

const MAX_ANSWER: usize = 4 * 1024 * 1024;
/// Issues fetched by one import.
const MAX_IMPORT: usize = 500;

pub struct Remote<'a> {
    s: &'a AppState,
    provider: Provider,
    /// Everything before the issue paths.
    base: String,
    /// The page of the repository (Azure DevOps: of the project), for addresses of work items.
    web: String,
    token: String,
    issue_type: String,
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// Text as the HTML Azure DevOps keeps: paragraphs and line breaks.
pub fn text_to_html(s: &str) -> String {
    s.split("\n\n")
        .filter(|p| !p.trim().is_empty())
        .map(|p| format!("<p>{}</p>", escape_html(p).replace('\n', "<br>")))
        .collect()
}

/// `(api base, web address)` of a connected repository.
fn addresses(provider: Provider, repo_url: &str) -> Option<(String, String)> {
    let url = reqwest::Url::parse(repo_url.trim_end_matches('/').trim_end_matches(".git")).ok()?;
    let origin = url.origin().ascii_serialization();
    let path = url.path().trim_matches('/').to_owned();
    let web = format!("{origin}/{path}");
    let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
    let base = match provider {
        Provider::Github | Provider::Gitea => {
            let [.., owner, repo] = parts.as_slice() else {
                return None;
            };
            let prefix = parts[..parts.len() - 2]
                .iter()
                .map(|p| format!("/{p}"))
                .collect::<String>();
            match provider {
                Provider::Gitea => format!("{origin}{prefix}/api/v1/repos/{owner}/{repo}"),
                _ if url.host_str() == Some("github.com") => {
                    format!("https://api.github.com/repos/{owner}/{repo}")
                }
                _ => format!("{origin}{prefix}/api/v3/repos/{owner}/{repo}"),
            }
        }
        Provider::Gitlab => {
            if parts.len() < 2 {
                return None;
            }
            format!("{origin}/api/v4/projects/{}", parts.join("%2F"))
        }
        // https://dev.azure.com/{organization}/{project}/_git/{repository}
        Provider::AzureDevops => {
            let at = parts.iter().position(|p| *p == "_git")?;
            let project = format!("{origin}/{}", parts[..at].join("/"));
            return Some((project.clone(), project));
        }
        Provider::Git => return None,
    };
    Some((base, web))
}

impl<'a> Remote<'a> {
    pub fn new(
        s: &'a AppState,
        provider: Provider,
        repo_url: &str,
        token: String,
        issue_type: &str,
    ) -> Result<Self, String> {
        let (base, web) = addresses(provider, repo_url)
            .ok_or_else(|| format!("{repo_url} is not the address of a repository"))?;
        Ok(Self {
            s,
            provider,
            base,
            web,
            token,
            issue_type: if issue_type.is_empty() {
                "Issue".to_owned()
            } else {
                issue_type.to_owned()
            },
        })
    }

    async fn call(
        &self,
        method: reqwest::Method,
        url: &str,
        body: Option<Value>,
        content_type: &str,
    ) -> Result<Value, String> {
        let auth = match self.provider {
            Provider::Gitea => ("authorization", format!("token {}", self.token)),
            Provider::Gitlab => ("private-token", self.token.clone()),
            Provider::AzureDevops => (
                "authorization",
                format!(
                    "Basic {}",
                    base64::engine::general_purpose::STANDARD.encode(format!(":{}", self.token))
                ),
            ),
            _ => ("authorization", format!("Bearer {}", self.token)),
        };
        let headers = vec![
            (auth.0.to_owned(), auth.1),
            ("accept".to_owned(), "application/json".to_owned()),
            ("content-type".to_owned(), content_type.to_owned()),
        ];
        let answer = deliver_sized(
            Delivery {
                url,
                method,
                body: body.map(|b| b.to_string().into_bytes()),
                headers,
                allow_http: self.s.config.webhook_allow_http,
                allow_private: self.s.config.webhook_allow_private,
            },
            MAX_ANSWER,
        )
        .await
        .map_err(|e| e.to_string())?;
        if !(200..300).contains(&answer.status) {
            return Err(format!("the repository answered {}", answer.status));
        }
        serde_json::from_str(&answer.body).map_err(|_| "the repository sent no JSON".to_owned())
    }

    async fn send(&self, method: reqwest::Method, url: &str, body: Value) -> Result<Value, String> {
        self.call(method, url, Some(body), "application/json").await
    }

    async fn get(&self, url: &str) -> Result<Value, String> {
        self.call(reqwest::Method::GET, url, None, "application/json")
            .await
    }

    pub fn work_item_url(&self, id: &str) -> String {
        format!("{}/_workitems/edit/{id}", self.web)
    }

    fn read(&self, v: &Value) -> Issue {
        match self.provider {
            Provider::Gitlab => events::gitlab_shaped(v),
            Provider::AzureDevops => {
                let id = events::id_at(v, "/id");
                let url = self.work_item_url(&id);
                events::azure_shaped(id, v.get("fields").unwrap_or(&Value::Null), url)
            }
            _ => events::github_shaped(v),
        }
    }

    /// Azure DevOps names its states per process: the one that means `category` for this type.
    async fn azure_state(&self, category: &str) -> Result<String, String> {
        let url = format!(
            "{}/_apis/wit/workitemtypes/{}/states?api-version=7.1",
            self.base,
            self.issue_type.replace(' ', "%20")
        );
        let states = self.get(&url).await?;
        states["value"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|s| s["category"].as_str() == Some(category))
            .and_then(|s| s["name"].as_str())
            .map(str::to_owned)
            .ok_or_else(|| format!("{} has no state of category {category}", self.issue_type))
    }

    pub async fn create(&self, title: &str, body: &str) -> Result<Issue, String> {
        let v = match self.provider {
            Provider::Gitlab => {
                let url = format!("{}/issues", self.base);
                self.send(
                    reqwest::Method::POST,
                    &url,
                    json!({"title": title, "description": body}),
                )
                .await?
            }
            Provider::AzureDevops => {
                let url = format!(
                    "{}/_apis/wit/workitems/${}?api-version=7.1",
                    self.base,
                    self.issue_type.replace(' ', "%20")
                );
                let patch = json!([
                    {"op": "add", "path": "/fields/System.Title", "value": title},
                    {"op": "add", "path": "/fields/System.Description", "value": text_to_html(body)},
                ]);
                self.call(
                    reqwest::Method::POST,
                    &url,
                    Some(patch),
                    "application/json-patch+json",
                )
                .await?
            }
            _ => {
                let url = format!("{}/issues", self.base);
                self.send(
                    reqwest::Method::POST,
                    &url,
                    json!({"title": title, "body": body}),
                )
                .await?
            }
        };
        let issue = self.read(&v);
        if issue.id.is_empty() {
            return Err("the repository did not say which issue it made".into());
        }
        Ok(issue)
    }

    /// `text`: title and body, if they changed. `closed`: the new state, if it changed.
    pub async fn update(
        &self,
        id: &str,
        text: Option<(&str, &str)>,
        closed: Option<bool>,
    ) -> Result<Issue, String> {
        let v = match self.provider {
            Provider::AzureDevops => {
                let mut patch = Vec::new();
                if let Some((title, body)) = text {
                    patch
                        .push(json!({"op": "add", "path": "/fields/System.Title", "value": title}));
                    patch.push(json!({"op": "add", "path": "/fields/System.Description", "value": text_to_html(body)}));
                }
                if let Some(closed) = closed {
                    let state = self
                        .azure_state(if closed { "Completed" } else { "Proposed" })
                        .await?;
                    patch
                        .push(json!({"op": "add", "path": "/fields/System.State", "value": state}));
                }
                let url = format!("{}/_apis/wit/workitems/{id}?api-version=7.1", self.base);
                self.call(
                    reqwest::Method::PATCH,
                    &url,
                    Some(json!(patch)),
                    "application/json-patch+json",
                )
                .await?
            }
            provider => {
                let gitlab = provider == Provider::Gitlab;
                let mut patch = serde_json::Map::new();
                if let Some((title, body)) = text {
                    patch.insert("title".into(), json!(title));
                    patch.insert(
                        if gitlab { "description" } else { "body" }.into(),
                        json!(body),
                    );
                }
                if let Some(closed) = closed {
                    if gitlab {
                        patch.insert(
                            "state_event".into(),
                            json!(if closed { "close" } else { "reopen" }),
                        );
                    } else {
                        patch.insert(
                            "state".into(),
                            json!(if closed { "closed" } else { "open" }),
                        );
                    }
                }
                let method = if gitlab {
                    reqwest::Method::PUT
                } else {
                    reqwest::Method::PATCH
                };
                let url = format!("{}/issues/{id}", self.base);
                self.send(method, &url, Value::Object(patch)).await?
            }
        };
        Ok(self.read(&v))
    }

    /// Returns the comment's id and its text as the repository holds it.
    pub async fn comment(&self, id: &str, text: &str) -> Result<(String, String), String> {
        let v = match self.provider {
            Provider::AzureDevops => {
                let url = format!(
                    "{}/_apis/wit/workItems/{id}/comments?api-version=7.1-preview.4",
                    self.base
                );
                self.send(
                    reqwest::Method::POST,
                    &url,
                    json!({"text": text_to_html(text)}),
                )
                .await?
            }
            Provider::Gitlab => {
                let url = format!("{}/issues/{id}/notes", self.base);
                self.send(reqwest::Method::POST, &url, json!({"body": text}))
                    .await?
            }
            _ => {
                let url = format!("{}/issues/{id}/comments", self.base);
                self.send(reqwest::Method::POST, &url, json!({"body": text}))
                    .await?
            }
        };
        Ok((events::id_at(&v, "/id"), events::normal(text)))
    }

    /// The open issues, oldest first.
    pub async fn open_issues(&self) -> Result<Vec<Issue>, String> {
        let mut found = Vec::new();
        if self.provider == Provider::AzureDevops {
            let done = self.azure_state("Completed").await?;
            let quoted = |s: &str| s.replace('\'', "''");
            let query = format!(
                "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] = '{}' AND [System.State] <> '{}' ORDER BY [System.Id]",
                quoted(&self.issue_type),
                quoted(&done)
            );
            let url = format!("{}/_apis/wit/wiql?api-version=7.1", self.base);
            let hits = self
                .send(reqwest::Method::POST, &url, json!({"query": query}))
                .await?;
            let ids: Vec<String> = hits["workItems"]
                .as_array()
                .into_iter()
                .flatten()
                .take(MAX_IMPORT)
                .map(|w| events::id_at(w, "/id"))
                .collect();
            for chunk in ids.chunks(200) {
                let url = format!(
                    "{}/_apis/wit/workitems?ids={}&api-version=7.1",
                    self.base,
                    chunk.join(",")
                );
                let items = self.get(&url).await?;
                found.extend(
                    items["value"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(|v| self.read(v)),
                );
            }
            return Ok(found);
        }
        let query = match self.provider {
            Provider::Gitlab => "state=opened&order_by=created_at&sort=asc&per_page=50",
            Provider::Gitea => "state=open&type=issues&limit=50",
            _ => "state=open&sort=created&direction=asc&per_page=50",
        };
        for page in 1..=(MAX_IMPORT / 50) {
            let url = format!("{}/issues?{query}&page={page}", self.base);
            let list = self.get(&url).await?;
            let list = list.as_array().ok_or("the repository sent no list")?;
            found.extend(
                list.iter()
                    // GitHub lists pull requests among the issues.
                    .filter(|v| v.get("pull_request").is_none_or(Value::is_null))
                    .map(|v| self.read(v)),
            );
            if list.is_empty() {
                break;
            }
        }
        Ok(found)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn api_addresses_follow_from_the_repository_address() {
        let base = |p, u| addresses(p, u).map(|a| a.0);
        assert_eq!(
            base(Provider::Github, "https://github.com/acme/app.git").as_deref(),
            Some("https://api.github.com/repos/acme/app")
        );
        assert_eq!(
            base(Provider::Github, "https://git.acme.test/acme/app").as_deref(),
            Some("https://git.acme.test/api/v3/repos/acme/app")
        );
        assert_eq!(
            base(Provider::Gitea, "https://acme.test/gitea/acme/app").as_deref(),
            Some("https://acme.test/gitea/api/v1/repos/acme/app")
        );
        assert_eq!(
            base(Provider::Gitlab, "https://gitlab.com/group/sub/app").as_deref(),
            Some("https://gitlab.com/api/v4/projects/group%2Fsub%2Fapp")
        );
        assert_eq!(
            base(
                Provider::AzureDevops,
                "https://dev.azure.com/org/Proj/_git/app"
            )
            .as_deref(),
            Some("https://dev.azure.com/org/Proj")
        );
        assert_eq!(base(Provider::Github, "https://github.com/acme"), None);
    }

    #[test]
    fn html_and_text_translate() {
        assert_eq!(
            text_to_html("a <b>\nc\n\nd"),
            "<p>a &lt;b&gt;<br>c</p><p>d</p>"
        );
        assert_eq!(
            events::html_to_text(&text_to_html("a <b>\nc\n\nd")),
            "a <b>\nc\n\nd"
        );
    }
}

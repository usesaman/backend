# Git repositories

A board's admins connect repositories under **Board settings → Repositories**. The server needs
`SAMAN_ENCRYPTION_KEY`; the webhook secret and access token are stored encrypted with it.

## What it does

- A branch, commit or pull request that names an issue key (`ABC-12`, any case) is shown on the
  issue, under **Development**. Only issues of the connected board are touched.
- The issue can move to a chosen status on a new branch or commit, an opened pull request and a
  merged one.
- With **issue sync** (one repository per board): new issues of the board are created in the
  repository and the other way round; title, description, open/closed and new comments are kept in
  step. **Import** brings over the open issues (up to 500).

Not synced: labels, assignees, priority, attachments, edited or deleted comments, deleted issues.
Issues that existed before the repository was connected are not sent to it.

## Webhook

Saman shows the address and the secret when the repository is added. GitHub, GitLab, Gitea and
Azure DevOps must be able to reach it.

| Provider | Secret goes into | Events |
| --- | --- | --- |
| GitHub | Secret (content type `application/json`) | Pushes, Pull requests; for sync also Issues, Issue comments |
| Gitea / Forgejo | Secret | Push, Pull request; for sync also Issues, Issue comment |
| GitLab | Secret token | Push, Merge request; for sync also Issues, Comments |
| Azure DevOps | Basic authentication password (user `saman`) | Code pushed, Pull request created and updated; for sync also Work item created, updated and commented on |

## Access token (issue sync only)

| Provider | Token needs |
| --- | --- |
| GitHub | fine-grained token for the repository: Issues read and write |
| Gitea / Forgejo | scope `write:issue` |
| GitLab | scope `api` |
| Azure DevOps | Work Items: read and write |

Azure DevOps has work items instead of issues. Set the type that stands for an issue: `Issue`
(Basic process), `User Story` (Agile) or `Product Backlog Item` (Scrum). Descriptions and comments
are sent as plain text.

A repository server on a private address needs `SAMAN_WEBHOOK_ALLOW_PRIVATE=true` (and
`SAMAN_WEBHOOK_ALLOW_HTTP=true` without TLS) for issue sync.

## Any other Git server

Choose **Git** and send JSON from a hook, signed with the secret:

```sh
#!/usr/bin/env bash
# hooks/post-receive; needs jq, curl and openssl
URL="https://saman.example.com/api/v1/repo-hooks/CONNECTION_ID"
SECRET="THE_SECRET"
while read -r old new ref; do
  [[ $ref == refs/heads/* && ! $new =~ ^0+$ ]] || continue
  range=$new
  [[ $old =~ ^0+$ ]] || range="$old..$new"
  commits=$(git log --max-count=100 --format='%H%x1f%an%x1f%B%x1e' "$range" |
    jq -Rs 'split("\u001e") | map(ltrimstr("\n") | select(length > 0) | split("\u001f")
      | {id: .[0], author: {name: .[1]}, message: .[2]})')
  body=$(jq -nc --arg ref "$ref" --argjson commits "$commits" '{event: "push", ref: $ref, commits: $commits}')
  signature=$(printf '%s' "$body" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')
  curl -fsS -X POST "$URL" -H 'content-type: application/json' \
    -H "x-saman-signature: sha256=$signature" --data-binary "$body" >/dev/null || true
done
```

Pull requests can be reported the same way:
`{"event": "pull_request", "number": 7, "title": "ABC-12 …", "branch": "…", "state": "open", "url": "…"}`
with `state` one of `draft`, `open`, `merged`, `closed`.

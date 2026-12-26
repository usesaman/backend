// The demo's connected repository: what a webhook would have told about two issues.
import type { DevLinkOut, GitRepositoryOut } from '../api/generated/model';
import { bad, done, notFound, ok, type On } from './http';
import { iso, lists, uid } from './seed';

const REPO = 'https://github.com/usesaman/example-app';
const webhook = (id: string) => `https://demo.example/api/v1/repo-hooks/${id}`;

export function repositoryRoutes(on: On) {
  const stage = (i: number) => uid(100 + i);
  let repositories: GitRepositoryOut[] = [
    {
      id: uid(9500),
      list_id: lists[0].id,
      provider: 'github',
      repo_url: REPO,
      branch_stage: stage(1),
      review_stage: stage(2),
      merged_stage: stage(3),
      enabled: true,
      has_token: true,
      sync_issues: true,
      issue_type: '',
      last_event_at: iso(-1, 16),
      last_error: null,
      webhook_url: webhook(uid(9500)),
    },
  ];
  const link = (
    n: number,
    kind: string,
    external_id: string,
    title: string,
    path: string,
    state: string | null,
  ): DevLinkOut => ({
    id: uid(9600 + n),
    kind,
    external_id,
    title,
    url: `${REPO}/${path}`,
    state,
    author: 'Demo User',
    provider: 'github',
    repo_url: REPO,
    updated_at: iso(-1, 8 + n),
  });
  const development: Record<string, DevLinkOut[]> = {
    [uid(1001)]: [
      link(5, 'issue', '12', 'Reporting and dashboards', 'issues/12', 'open'),
      link(
        1,
        'pull_request',
        '42',
        'Add the burndown chart',
        'pull/42',
        'open',
      ),
      link(
        2,
        'branch',
        'feature/burndown',
        'feature/burndown',
        'tree/feature/burndown',
        null,
      ),
      link(
        3,
        'commit',
        '9f1c2ab7d0',
        'Draw the ideal line',
        'commit/9f1c2ab7d0',
        null,
      ),
    ],
    [uid(1002)]: [
      link(
        4,
        'pull_request',
        '39',
        'Export a project as CSV',
        'pull/39',
        'merged',
      ),
    ],
  };

  on('GET', '/cards/{id}/development', ({ p }) => ok(development[p[0]] ?? []));
  on('GET', '/lists/{id}/repositories', ({ p }) =>
    ok({
      available: true,
      repositories: repositories.filter((r) => r.list_id === p[0]),
    }),
  );
  on('POST', '/lists/{id}/repositories', ({ p, b }) => {
    const url = String(b.repo_url ?? '');
    if (!/^https?:\/\//.test(url))
      return bad('the repository address must be a web address (https://…)');
    const id = crypto.randomUUID();
    const repository = {
      ...(b as Partial<GitRepositoryOut>),
      id,
      list_id: p[0],
      provider: String(b.provider),
      repo_url: url,
      enabled: true,
      last_event_at: null,
      last_error: null,
      has_token: Boolean(b.token),
      sync_issues: Boolean(b.sync_issues),
      issue_type: String(b.issue_type ?? ''),
      webhook_url: webhook(id),
    } as GitRepositoryOut;
    delete (repository as { token?: unknown }).token;
    repositories.push(repository);
    return ok({ repository, secret: 'demo-only-not-a-secret' });
  });
  const find = (id: string) => repositories.find((r) => r.id === id);
  on('PUT', '/repositories/{id}', ({ p, b }) => {
    const r = find(p[0]);
    if (!r) return notFound();
    const { token, ...rest } = b;
    Object.assign(r, rest);
    if (token !== undefined && token !== null) r.has_token = token !== '';
    return ok(r);
  });
  on('POST', '/repositories/{id}/import', ({ p }) =>
    find(p[0]) ? ok({ imported: 0 }) : notFound(),
  );
  on('POST', '/repositories/{id}/secret', ({ p }) => {
    const r = find(p[0]);
    return r
      ? ok({ repository: r, secret: 'demo-only-new-secret' })
      : notFound();
  });
  on('DELETE', '/repositories/{id}', ({ p }) => {
    if (!find(p[0])) return notFound();
    repositories = repositories.filter((r) => r.id !== p[0]);
    return done();
  });
}

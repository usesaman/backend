'use client';

import { Chip } from '@heroui/react';
import {
  CircleDot,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useGetCardDevelopment } from '../../api/generated/git-repositories/git-repositories';
import type { DevLinkOut } from '../../api/generated/model';
import { body } from '../../lib/api';
import { relativeTime } from '../../lib/format';

const ICON = {
  pull_request: GitPullRequest,
  branch: GitBranch,
  commit: GitCommitHorizontal,
  issue: CircleDot,
} as const;

const COLOR = {
  open: 'accent',
  merged: 'success',
  closed: 'danger',
  draft: 'default',
} as const;

const ORDER = ['issue', 'pull_request', 'branch', 'commit'] as const;

/** Pull requests, branches and commits that name the issue. Nothing to show, nothing drawn. */
export function Development({ cardId }: { cardId: string }) {
  const t = useTranslations('issue');
  const links = body(useGetCardDevelopment(cardId).data) ?? [];
  if (links.length === 0) return null;
  const sorted = [...links].sort(
    (a, b) =>
      ORDER.indexOf(a.kind as (typeof ORDER)[number]) -
      ORDER.indexOf(b.kind as (typeof ORDER)[number]),
  );
  return (
    <section aria-label={t('development')} data-testid="development">
      <h3 className="mb-2 text-base font-semibold">{t('development')}</h3>
      <ul className="divide-y divide-separator overflow-hidden rounded-xl border border-separator">
        {sorted.map((l) => (
          <DevRow key={l.id} link={l} />
        ))}
      </ul>
    </section>
  );
}

function DevRow({ link: l }: { link: DevLinkOut }) {
  const t = useTranslations('issue');
  const locale = useLocale();
  const Icon = ICON[l.kind as keyof typeof ICON] ?? GitBranch;
  const label =
    l.kind === 'commit'
      ? l.external_id.slice(0, 7)
      : l.kind === 'pull_request' || l.kind === 'issue'
        ? `#${l.external_id}`
        : null;
  const state = l.state as keyof typeof COLOR | null | undefined;
  const title = <span className="truncate">{l.title || l.external_id}</span>;
  return (
    <li className="flex items-center gap-2 px-3 py-2 text-sm">
      <Icon size={14} className="shrink-0 text-muted" aria-label={t(l.kind)} />
      {label && (
        <span className="shrink-0 font-mono text-xs text-muted">{label}</span>
      )}
      {l.url ? (
        <a
          href={l.url}
          target="_blank"
          rel="noreferrer"
          className="min-w-0 flex-1 truncate hover:underline"
        >
          {title}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate">{title}</span>
      )}
      {state && (
        <Chip size="sm" variant="soft" color={COLOR[state]}>
          {t(`devState.${state}`)}
        </Chip>
      )}
      <span className="hidden shrink-0 text-xs text-muted sm:inline">
        {relativeTime(l.updated_at, locale)}
      </span>
    </li>
  );
}

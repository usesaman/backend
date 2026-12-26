'use client';

import { Button, Chip, Label, Switch, toast } from '@heroui/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Copy,
  Download,
  GitBranch,
  KeyRound,
  Plus,
  Trash2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  useCreateGitRepository,
  useDeleteGitRepository,
  useImportGitRepositoryIssues,
  useListGitRepositories,
  useRotateGitRepositorySecret,
  useUpdateGitRepository,
} from '../../api/generated/git-repositories/git-repositories';
import type {
  ListDetail,
  GitRepositoryOut,
  GitRepositorySecretOut,
} from '../../api/generated/model';
import { body, errorKind, serverMessage } from '../../lib/api';
import { relativeTime } from '../../lib/format';
import { confirmAction } from '../ui/confirm-bar';
import { SimpleSelect, TextInput } from '../ui/inputs';
import { Panel } from '../ui/settings';

export const PROVIDERS = [
  { value: 'github', label: 'GitHub' },
  { value: 'azure_devops', label: 'Azure DevOps' },
  { value: 'gitlab', label: 'GitLab' },
  { value: 'gitea', label: 'Gitea / Forgejo' },
  { value: 'git', label: 'Git' },
] as const;

type ProviderId = (typeof PROVIDERS)[number]['value'];

export const providerName = (id: string) =>
  PROVIDERS.find((p) => p.value === id)?.label ?? id;

type Stages = {
  branch_stage: string | null;
  review_stage: string | null;
  merged_stage: string | null;
};

const STAGE_FIELDS = ['branch_stage', 'review_stage', 'merged_stage'] as const;

function copy(text: string, done: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success(done));
}

/** The repositories of one board: their webhooks link work in Git to the board's issues. */
export function ProjectRepositories({ list }: { list: ListDetail }) {
  const t = useTranslations('psettings.repositories');
  const found = body(useListGitRepositories(list.id).data);
  const [adding, setAdding] = useState(false);
  // The secret is shown once, right after it was made.
  const [fresh, setFresh] = useState<GitRepositorySecretOut | null>(null);
  if (!found) return null;
  return (
    <div className="flex flex-col gap-6">
      {!found.available && (
        <p className="rounded-lg bg-warning/10 px-4 py-3 text-sm text-foreground">
          {t('unavailable')}
        </p>
      )}
      {fresh && <SecretBox made={fresh} onClose={() => setFresh(null)} />}
      {found.repositories.length === 0 && !adding && (
        <p className="text-sm text-muted">{t('empty')}</p>
      )}
      {found.repositories.map((r) => (
        <RepositoryCard
          key={r.id}
          list={list}
          repository={r}
          onSecret={setFresh}
        />
      ))}
      {adding ? (
        <AddRepository
          list={list}
          onDone={(made) => {
            setAdding(false);
            if (made) setFresh(made);
          }}
        />
      ) : (
        found.available && (
          <div>
            <Button
              size="sm"
              onPress={() => setAdding(true)}
              data-testid="add-repository"
            >
              <Plus size={14} />
              {t('add')}
            </Button>
          </div>
        )
      )}
    </div>
  );
}

function useFail() {
  const te = useTranslations('errors');
  return (e: unknown) => toast.danger(serverMessage(e) ?? te(errorKind(e)));
}

function StageSelects({
  list,
  value,
  onChange,
}: {
  list: ListDetail;
  value: Stages;
  onChange: (v: Stages) => void;
}) {
  const t = useTranslations('psettings.repositories');
  const options = [...list.stages]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((s) => ({ value: s.id, label: s.name }));
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {STAGE_FIELDS.map((field) => (
        <SimpleSelect
          key={field}
          label={t(field)}
          value={value[field]}
          onChange={(v) => onChange({ ...value, [field]: v })}
          options={options}
          placeholder={t('stay')}
          allowEmpty
          testId={`repository-${field}`}
        />
      ))}
    </div>
  );
}

type Sync = { sync_issues: boolean; token: string; issue_type: string };

function Toggle({
  label,
  isSelected,
  onChange,
  testId,
}: {
  label: string;
  isSelected: boolean;
  onChange: (v: boolean) => void;
  testId?: string;
}) {
  return (
    <Switch isSelected={isSelected} onChange={onChange} data-testid={testId}>
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        <Label>{label}</Label>
      </Switch.Content>
    </Switch>
  );
}

function SyncFields({
  provider,
  value,
  onChange,
}: {
  provider: string | null;
  value: Sync;
  onChange: (v: Sync) => void;
}) {
  const t = useTranslations('psettings.repositories');
  return (
    <div className="flex flex-col gap-3">
      <Toggle
        label={t('sync')}
        isSelected={value.sync_issues}
        onChange={(sync_issues) => onChange({ ...value, sync_issues })}
        testId="repository-sync"
      />
      <p className="text-xs text-muted">{t('syncHelp')}</p>
      {value.sync_issues && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextInput
            label={t('token')}
            type="password"
            value={value.token}
            onChange={(token) => onChange({ ...value, token })}
            name="token"
          />
          {provider === 'azure_devops' && (
            <TextInput
              label={t('issueType')}
              value={value.issue_type}
              onChange={(issue_type) => onChange({ ...value, issue_type })}
              placeholder="Issue"
              name="issue_type"
            />
          )}
        </div>
      )}
    </div>
  );
}

function AddRepository({
  list,
  onDone,
}: {
  list: ListDetail;
  onDone: (made?: GitRepositorySecretOut) => void;
}) {
  const t = useTranslations('psettings.repositories');
  const qc = useQueryClient();
  const create = useCreateGitRepository();
  const fail = useFail();
  const [provider, setProvider] = useState<string | null>('github');
  const [url, setUrl] = useState('');
  const [sync, setSync] = useState<Sync>({
    sync_issues: false,
    token: '',
    issue_type: '',
  });
  const stageAt = (i: number) =>
    [...list.stages].sort((a, b) => a.sort_order - b.sort_order).at(i)?.id;
  // The usual way through a board: started, then done once merged.
  const [stages, setStages] = useState<Stages>({
    branch_stage: stageAt(1) ?? null,
    review_stage: list.stages.length > 3 ? (stageAt(-2) ?? null) : null,
    merged_stage: stageAt(-1) ?? null,
  });
  return (
    <Panel testId="new-repository">
      <Panel.Header>
        <Panel.Title>{t('add')}</Panel.Title>
      </Panel.Header>
      <Panel.Content>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!provider || !url.trim()) return;
            try {
              const made = body(
                await create.mutateAsync({
                  id: list.id,
                  data: {
                    provider,
                    repo_url: url.trim(),
                    ...stages,
                    ...(provider === 'git' ? {} : sync),
                  },
                }),
              );
              await qc.invalidateQueries();
              onDone(made);
            } catch (error) {
              fail(error);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
            <SimpleSelect
              label={t('provider')}
              value={provider}
              onChange={setProvider}
              options={[...PROVIDERS]}
              testId="repository-provider"
            />
            <TextInput
              label={t('url')}
              value={url}
              onChange={setUrl}
              placeholder="https://github.com/acme/app"
              name="repo_url"
            />
          </div>
          <StageSelects list={list} value={stages} onChange={setStages} />
          {provider !== 'git' && (
            <SyncFields provider={provider} value={sync} onChange={setSync} />
          )}
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              isDisabled={
                !url.trim() ||
                create.isPending ||
                (provider !== 'git' && sync.sync_issues && !sync.token.trim())
              }
              data-testid="connect-repository"
            >
              {t('connect')}
            </Button>
            <Button size="sm" variant="tertiary" onPress={() => onDone()}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      </Panel.Content>
    </Panel>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useTranslations('psettings.repositories');
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-surface px-2 py-1.5 font-mono text-xs">
          {value}
        </code>
        <Button
          isIconOnly
          size="sm"
          variant="tertiary"
          aria-label={`${t('copy')}: ${label}`}
          onPress={() => copy(value, t('copied'))}
        >
          <Copy size={14} />
        </Button>
      </div>
    </div>
  );
}

function SecretBox({
  made,
  onClose,
}: {
  made: GitRepositorySecretOut;
  onClose: () => void;
}) {
  const t = useTranslations('psettings.repositories');
  const provider = made.repository.provider as ProviderId;
  return (
    <output
      className="flex flex-col gap-3 rounded-xl border border-warning/50 bg-warning/10 p-4"
      data-testid="repository-secret"
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <KeyRound size={14} />
        {t('secretTitle', { provider: providerName(provider) })}
      </p>
      <p className="text-xs text-foreground">{t('secretOnce')}</p>
      <CopyRow label={t('webhookUrl')} value={made.repository.webhook_url} />
      <CopyRow label={t('secret')} value={made.secret} />
      <p className="whitespace-pre-line text-xs text-foreground">
        {t(`setup.${provider}`)}
      </p>
      <div>
        <Button size="sm" variant="tertiary" onPress={onClose}>
          {t('done')}
        </Button>
      </div>
    </output>
  );
}

function RepositoryCard({
  list,
  repository: r,
  onSecret,
}: {
  list: ListDetail;
  repository: GitRepositoryOut;
  onSecret: (made: GitRepositorySecretOut) => void;
}) {
  const t = useTranslations('psettings.repositories');
  const locale = useLocale();
  const qc = useQueryClient();
  const update = useUpdateGitRepository();
  const remove = useDeleteGitRepository();
  const rotate = useRotateGitRepositorySecret();
  const fail = useFail();
  const importIssues = useImportGitRepositoryIssues();
  const [token, setToken] = useState('');
  const run = async (what: () => Promise<unknown>) => {
    try {
      await what();
      await qc.invalidateQueries();
    } catch (e) {
      fail(e);
    }
  };
  const save = (patch: Partial<Stages & Sync & { enabled: boolean }>) =>
    run(() =>
      update.mutateAsync({
        id: r.id,
        data: {
          repo_url: r.repo_url,
          enabled: r.enabled,
          branch_stage: r.branch_stage ?? null,
          review_stage: r.review_stage ?? null,
          merged_stage: r.merged_stage ?? null,
          sync_issues: r.sync_issues,
          issue_type: r.issue_type,
          ...patch,
        },
      }),
    );
  return (
    <Panel testId="repository">
      <Panel.Header className="items-center">
        <div className="min-w-0">
          <Panel.Title className="flex items-center gap-2">
            <GitBranch size={14} />
            <span className="truncate">
              {r.repo_url.replace(/^https?:\/\//, '')}
            </span>
            <Chip size="sm" variant="soft">
              {providerName(r.provider)}
            </Chip>
          </Panel.Title>
          <Panel.Description>
            {r.last_event_at
              ? t('lastEvent', {
                  time: relativeTime(r.last_event_at, locale),
                })
              : t('noEvent')}
          </Panel.Description>
        </div>
        <Toggle
          label={t('enabled')}
          isSelected={r.enabled}
          onChange={(enabled) => void save({ enabled })}
        />
      </Panel.Header>
      <Panel.Content className="flex flex-col gap-4">
        {r.last_error && (
          <p className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-foreground">
            {r.last_error}
          </p>
        )}
        <CopyRow label={t('webhookUrl')} value={r.webhook_url} />
        <StageSelects
          list={list}
          value={{
            branch_stage: r.branch_stage ?? null,
            review_stage: r.review_stage ?? null,
            merged_stage: r.merged_stage ?? null,
          }}
          onChange={(v) => void save(v)}
        />
        {r.provider !== 'git' && (
          <div className="flex flex-col gap-3 border-t border-separator pt-4">
            <Toggle
              label={t('sync')}
              isSelected={r.sync_issues}
              onChange={(sync_issues) =>
                void save({
                  sync_issues,
                  ...(token.trim() ? { token: token.trim() } : {}),
                })
              }
            />
            <p className="text-xs text-muted">{t('syncHelp')}</p>
            <form
              className="flex items-end gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!token.trim()) return;
                await save({ token: token.trim() });
                setToken('');
              }}
            >
              <div className="min-w-0 flex-1">
                <TextInput
                  label={r.has_token ? t('newToken') : t('token')}
                  type="password"
                  value={token}
                  onChange={setToken}
                  name="token"
                />
              </div>
              <Button type="submit" size="sm" isDisabled={!token.trim()}>
                {t('saveToken')}
              </Button>
            </form>
            {r.sync_issues && (
              <div>
                <Button
                  size="sm"
                  variant="tertiary"
                  isDisabled={importIssues.isPending}
                  onPress={() =>
                    void run(async () => {
                      const found = body(
                        await importIssues.mutateAsync({ id: r.id }),
                      );
                      toast.success(
                        t('imported', { count: found?.imported ?? 0 }),
                      );
                    })
                  }
                >
                  <Download size={14} />
                  {t('import')}
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="tertiary"
            onPress={async () => {
              if (
                !(await confirmAction(t('confirmRotate'), {
                  action: t('rotate'),
                }))
              )
                return;
              await run(async () => {
                const made = body(await rotate.mutateAsync({ id: r.id }));
                if (made) onSecret(made);
              });
            }}
          >
            <KeyRound size={14} />
            {t('rotate')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={async () => {
              if (
                await confirmAction(t('confirmRemove'), { action: t('remove') })
              )
                await run(() => remove.mutateAsync({ id: r.id }));
            }}
          >
            <Trash2 size={14} />
            {t('remove')}
          </Button>
        </div>
      </Panel.Content>
    </Panel>
  );
}

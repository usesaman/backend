-- Git repositories connected to a board: their webhooks link branches, commits and pull requests to
-- issues and can move those issues on.
CREATE TABLE repo_connections (
    id              uuid PRIMARY KEY,
    list_id         uuid NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    provider        text NOT NULL CHECK (provider IN ('github','azure_devops','gitlab','gitea','git')),
    repo_url        text NOT NULL CHECK (char_length(repo_url) BETWEEN 1 AND 500),
    -- The webhook secret, encrypted with SAMAN_ENCRYPTION_KEY and bound to this row's id.
    secret_enc      bytea NOT NULL,
    -- Where an issue goes when work on it shows up in the repository. NULL: it stays where it is.
    branch_stage    uuid REFERENCES list_stages(id) ON DELETE SET NULL,
    review_stage    uuid REFERENCES list_stages(id) ON DELETE SET NULL,
    merged_stage    uuid REFERENCES list_stages(id) ON DELETE SET NULL,
    enabled         boolean NOT NULL DEFAULT true,
    last_event_at   timestamptz,
    last_error      text,
    created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX repo_connections_list_idx ON repo_connections(list_id);

-- What a repository told us about an issue.
CREATE TABLE card_dev_links (
    id                uuid PRIMARY KEY,
    card_id           uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    connection_id     uuid NOT NULL REFERENCES repo_connections(id) ON DELETE CASCADE,
    kind              text NOT NULL CHECK (kind IN ('branch','commit','pull_request')),
    external_id       text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 255),
    title             text NOT NULL DEFAULT '',
    url               text NOT NULL DEFAULT '',
    state             text CHECK (state IN ('draft','open','merged','closed')),
    author            text NOT NULL DEFAULT '',
    -- The sender's own time of the change, so a late delivery cannot undo a newer one.
    remote_updated_at timestamptz,
    updated_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (connection_id, card_id, kind, external_id)
);
CREATE INDEX card_dev_links_card_idx ON card_dev_links(card_id);

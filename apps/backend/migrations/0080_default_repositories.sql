-- Repositories Saman brings itself (src/services/extensions/defaults.json). An administrator can switch
-- one off, but not remove it.
ALTER TABLE extension_repositories ADD COLUMN builtin boolean NOT NULL DEFAULT false;

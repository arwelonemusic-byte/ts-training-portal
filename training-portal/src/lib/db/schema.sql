CREATE TABLE IF NOT EXISTS test_results (
  id            SERIAL PRIMARY KEY,
  user_id       VARCHAR(20) NOT NULL,
  test_id       VARCHAR(64) NOT NULL,
  score         INTEGER NOT NULL,
  total         INTEGER NOT NULL,
  passed        BOOLEAN NOT NULL,
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, test_id)
);

CREATE INDEX IF NOT EXISTS idx_test_results_user_id ON test_results(user_id);

-- The CMS creates and migrates the cms_* tables itself on first use
-- (src/lib/cms/pgStore.ts). They are listed here for reference.

CREATE TABLE IF NOT EXISTS cms_meta (
  key   VARCHAR(64) PRIMARY KEY,  -- one-time seed steps that already ran
  value TEXT NOT NULL DEFAULT ''
);

-- Tabs on the home page («Основы», «Допы», ...)
CREATE TABLE IF NOT EXISTS cms_tabs (
  id         VARCHAR(64) PRIMARY KEY,
  title      TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cards inside a tab, with the Discord roles they need and grant
CREATE TABLE IF NOT EXISTS cms_tiers (
  id             VARCHAR(64) PRIMARY KEY,
  tab_id         VARCHAR(64) NOT NULL DEFAULT 'extras',
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  required_roles JSONB NOT NULL DEFAULT '[]'::jsonb,  -- needed to open the card
  grants_role    TEXT,                                -- having it marks the card passed
  bot_roles      JSONB NOT NULL DEFAULT '[]'::jsonb,  -- assigned when all tests pass
  requires_in_game_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  hidden         BOOLEAN NOT NULL DEFAULT FALSE,             -- left out of the portal for now
  sort_order     INTEGER NOT NULL DEFAULT 100,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cms_manuals (
  slug       VARCHAR(64) PRIMARY KEY,
  title      TEXT NOT NULL,
  markdown   TEXT NOT NULL DEFAULT '',
  status     VARCHAR(16) NOT NULL DEFAULT 'published',
  placement  VARCHAR(16) NOT NULL DEFAULT 'tier',
  tier_id    VARCHAR(64),
  sort_order INTEGER NOT NULL DEFAULT 100,
  test_id    VARCHAR(64),                 -- test_results key while the article has a test
  test       JSONB,                       -- { passThreshold, questions[] }
  is_core    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT,
  version    INTEGER NOT NULL DEFAULT 1,  -- bumped on every write, for conflict checks
  draft      JSONB                        -- unpublished edits to a published article
);

CREATE TABLE IF NOT EXISTS cms_manual_revisions (
  id          SERIAL PRIMARY KEY,
  manual_slug VARCHAR(64) NOT NULL REFERENCES cms_manuals(slug) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  markdown    TEXT NOT NULL,
  saved_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  saved_by    TEXT
);

CREATE INDEX IF NOT EXISTS idx_cms_revisions_slug_saved
  ON cms_manual_revisions(manual_slug, saved_at DESC);

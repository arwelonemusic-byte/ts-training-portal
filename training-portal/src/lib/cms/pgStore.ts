import { getDb } from "@/lib/db";
import {
  buildInitialSeed,
  type CmsManual,
  type CmsManualDraft,
  type CmsManualRevision,
  type CmsManualRevisionSummary,
  type CmsStore,
  type CmsTab,
  type CmsTest,
  type CmsTier,
  type CreateManualInput,
  type ManualPlacement,
  type ManualStatus,
  type SaveManualInput,
  type SaveManualResult,
  type TierSettings,
} from "./types";

interface ManualRow {
  slug: string;
  title: string;
  markdown: string;
  status: string;
  placement: string;
  tier_id: string | null;
  sort_order: number;
  test_id: string | null;
  test: CmsTest | string | null;
  is_core: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  updated_by: string | null;
  version: number;
  draft: (Partial<CmsManualDraft> & { title: string }) | string | null;
}

interface RevisionSummaryRow {
  id: number;
  manual_slug: string;
  title: string;
  saved_at: Date | string;
  saved_by: string | null;
}

interface RevisionRow extends RevisionSummaryRow {
  markdown: string;
}

interface TabRow {
  id: string;
  title: string;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

interface TierRow {
  id: string;
  tab_id: string;
  title: string;
  description: string;
  required_roles: string[] | string;
  grants_role: string | null;
  bot_roles: string[] | string;
  requires_in_game_confirmation: boolean;
  hidden: boolean;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

const MANUAL_COLS = [
  "slug",
  "title",
  "markdown",
  "status",
  "placement",
  "tier_id",
  "sort_order",
  "test_id",
  "test",
  "is_core",
  "created_at",
  "updated_at",
  "updated_by",
  "version",
  "draft",
];

const TIER_COLS = [
  "id",
  "tab_id",
  "title",
  "description",
  "required_roles",
  "grants_role",
  "bot_roles",
  "requires_in_game_confirmation",
  "hidden",
  "sort_order",
  "created_at",
  "updated_at",
];

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseJson<T>(value: T | string | null): T | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? (JSON.parse(value) as T) : value;
}

function toJson(value: unknown): string | null {
  return value === null || value === undefined ? null : JSON.stringify(value);
}

function mapManual(row: ManualRow): CmsManual {
  const test = parseJson<CmsTest>(row.test);
  const rawDraft = parseJson(row.draft);
  // Drafts saved before tests moved here have no `test` key: they keep the
  // live test.
  const draft: CmsManualDraft | null = rawDraft
    ? {
        title: rawDraft.title,
        markdown: rawDraft.markdown ?? "",
        placement: rawDraft.placement === "unlisted" ? "unlisted" : "tier",
        tierId: rawDraft.tierId ?? null,
        test: rawDraft.test === undefined ? test : rawDraft.test,
        savedAt: rawDraft.savedAt ?? toIso(row.updated_at),
        savedBy: rawDraft.savedBy ?? null,
      }
    : null;
  return {
    slug: row.slug,
    title: row.title,
    markdown: row.markdown,
    status: (row.status === "draft" ? "draft" : "published") as ManualStatus,
    placement: (row.placement === "unlisted" ? "unlisted" : "tier") as ManualPlacement,
    tierId: row.tier_id,
    sortOrder: Number(row.sort_order),
    testId: row.test_id,
    test,
    isCore: Boolean(row.is_core),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    updatedBy: row.updated_by,
    version: Number(row.version),
    draft,
  };
}

function mapRevisionSummary(row: RevisionSummaryRow): CmsManualRevisionSummary {
  return {
    id: Number(row.id),
    manualSlug: row.manual_slug,
    title: row.title,
    savedAt: toIso(row.saved_at),
    savedBy: row.saved_by,
  };
}

function mapRevision(row: RevisionRow): CmsManualRevision {
  return {
    ...mapRevisionSummary(row),
    markdown: row.markdown,
  };
}

function mapTab(row: TabRow): CmsTab {
  return {
    id: row.id,
    title: row.title,
    sortOrder: Number(row.sort_order),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapTier(row: TierRow): CmsTier {
  return {
    id: row.id,
    tabId: row.tab_id,
    title: row.title,
    description: row.description,
    requiredRoles: parseJson<string[]>(row.required_roles) ?? [],
    grantsRole: row.grants_role,
    botRoles: parseJson<string[]>(row.bot_roles) ?? [],
    requiresInGameConfirmation: Boolean(row.requires_in_game_confirmation),
    hidden: Boolean(row.hidden),
    sortOrder: Number(row.sort_order),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

let readyPromise: Promise<void> | null = null;

async function initSchemaAndSeed(): Promise<void> {
  const sql = getDb();

  // One-time steps record themselves here, so that something an editor
  // deleted (a card, a test) is not seeded back on the next start.
  await sql`
    CREATE TABLE IF NOT EXISTS cms_meta (
      key   VARCHAR(64) PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS cms_tabs (
      id         VARCHAR(64) PRIMARY KEY,
      title      TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 100,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS cms_tiers (
      id             VARCHAR(64) PRIMARY KEY,
      title          TEXT NOT NULL,
      description    TEXT NOT NULL DEFAULT '',
      required_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      sort_order     INTEGER NOT NULL DEFAULT 100,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Added when cards moved from code into the CMS. Cards created before
  // then were always «Допы» cards.
  await sql`
    ALTER TABLE cms_tiers
      ADD COLUMN IF NOT EXISTS tab_id VARCHAR(64) NOT NULL DEFAULT 'extras',
      ADD COLUMN IF NOT EXISTS grants_role TEXT,
      ADD COLUMN IF NOT EXISTS bot_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS requires_in_game_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS cms_manuals (
      slug       VARCHAR(64) PRIMARY KEY,
      title      TEXT NOT NULL,
      markdown   TEXT NOT NULL DEFAULT '',
      status     VARCHAR(16) NOT NULL DEFAULT 'published',
      placement  VARCHAR(16) NOT NULL DEFAULT 'tier',
      tier_id    VARCHAR(64),
      sort_order INTEGER NOT NULL DEFAULT 100,
      test_id    VARCHAR(64),
      is_core    BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by TEXT
    )
  `;

  // Added later: a write counter for conflict detection, pending drafts,
  // and the article's test.
  await sql`
    ALTER TABLE cms_manuals
      ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS draft JSONB,
      ADD COLUMN IF NOT EXISTS test JSONB
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS cms_manual_revisions (
      id          SERIAL PRIMARY KEY,
      manual_slug VARCHAR(64) NOT NULL REFERENCES cms_manuals(slug) ON DELETE CASCADE,
      title       TEXT NOT NULL,
      markdown    TEXT NOT NULL,
      saved_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      saved_by    TEXT
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_cms_revisions_slug_saved
      ON cms_manual_revisions(manual_slug, saved_at DESC)
  `;

  // Article slugs (up to 63 characters) are the result keys of new tests.
  await sql`
    ALTER TABLE IF EXISTS test_results ALTER COLUMN test_id TYPE VARCHAR(64)
  `;

  const seed = buildInitialSeed();
  for (const m of seed.manuals) {
    const inserted = (await sql`
      INSERT INTO cms_manuals (
        slug, title, markdown, status, placement, tier_id, sort_order, test_id, test, is_core, updated_by
      )
      VALUES (
        ${m.slug}, ${m.title}, ${m.markdown}, ${m.status}, ${m.placement},
        ${m.tierId}, ${m.sortOrder}, ${m.testId}, ${toJson(m.test)}::jsonb, ${m.isCore}, ${m.updatedBy}
      )
      ON CONFLICT (slug) DO NOTHING
      RETURNING slug
    `) as { slug: string }[];

    if (inserted.length > 0) {
      await sql`
        INSERT INTO cms_manual_revisions (manual_slug, title, markdown, saved_by)
        VALUES (${m.slug}, ${m.title}, ${m.markdown}, ${m.updatedBy})
      `;
    }
  }

  const done = new Set(
    ((await sql`SELECT key FROM cms_meta`) as { key: string }[]).map((r) => r.key),
  );

  // The tabs and core cards that used to be hard-coded in training.ts.
  if (!done.has("seed:structure")) {
    for (const t of seed.tabs) {
      await sql`
        INSERT INTO cms_tabs (id, title, sort_order)
        VALUES (${t.id}, ${t.title}, ${t.sortOrder})
        ON CONFLICT (id) DO NOTHING
      `;
    }
    for (const t of seed.tiers) {
      await sql`
        INSERT INTO cms_tiers (
          id, tab_id, title, description, required_roles, grants_role, bot_roles,
          requires_in_game_confirmation, sort_order
        )
        VALUES (
          ${t.id}, ${t.tabId}, ${t.title}, ${t.description},
          ${JSON.stringify(t.requiredRoles)}::jsonb, ${t.grantsRole},
          ${JSON.stringify(t.botRoles)}::jsonb, ${t.requiresInGameConfirmation}, ${t.sortOrder}
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
    await sql`INSERT INTO cms_meta (key) VALUES ('seed:structure') ON CONFLICT DO NOTHING`;
  }

  // Tests used to live in src/data/tests. Articles that still point at one
  // get it copied in.
  if (!done.has("seed:tests")) {
    for (const m of seed.manuals) {
      if (!m.test || !m.testId) continue;
      await sql`
        UPDATE cms_manuals
        SET test = ${JSON.stringify(m.test)}::jsonb
        WHERE slug = ${m.slug} AND test_id = ${m.testId} AND test IS NULL
      `;
    }
    await sql`INSERT INTO cms_meta (key) VALUES ('seed:tests') ON CONFLICT DO NOTHING`;
  }
}

async function ensureReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = initSchemaAndSeed().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  await readyPromise;
}

export const pgCmsStore: CmsStore = {
  async listManuals() {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT ${sql(MANUAL_COLS)}
      FROM cms_manuals
      ORDER BY sort_order ASC, created_at ASC
    `) as ManualRow[];
    return rows.map(mapManual);
  },

  async getManual(slug) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT ${sql(MANUAL_COLS)}
      FROM cms_manuals
      WHERE slug = ${slug}
      LIMIT 1
    `) as ManualRow[];
    return rows[0] ? mapManual(rows[0]) : null;
  },

  async createManual(input: CreateManualInput) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      INSERT INTO cms_manuals (
        slug, title, markdown, status, placement, tier_id, sort_order, test_id, test, is_core, updated_by
      )
      VALUES (
        ${input.slug}, ${input.title}, ${input.markdown}, ${input.status},
        ${input.placement}, ${input.tierId}, ${input.sortOrder},
        ${input.test ? input.slug : null}, ${toJson(input.test)}::jsonb, ${false}, ${input.updatedBy}
      )
      RETURNING ${sql(MANUAL_COLS)}
    `) as ManualRow[];

    await sql`
      INSERT INTO cms_manual_revisions (manual_slug, title, markdown, saved_by)
      VALUES (${input.slug}, ${input.title}, ${input.markdown}, ${input.updatedBy})
    `;

    return mapManual(rows[0]);
  },

  async saveManual(slug: string, input: SaveManualInput) {
    await ensureReady();
    const sql = getDb();
    const c = input.content;
    const expected = input.expectedVersion;
    const testJson = toJson(c.test);

    // The version check is in the WHERE clause, so two saves racing each
    // other cannot both succeed. SET expressions see the row's old values.
    const rows = (input.target === "live"
      ? await sql`
          UPDATE cms_manuals
          SET
            title = ${c.title},
            markdown = ${c.markdown},
            status = ${input.status},
            placement = ${c.placement},
            sort_order = CASE
              WHEN tier_id IS DISTINCT FROM ${c.tierId}::varchar THEN ${input.sortOrderIfMoved}::int
              ELSE sort_order
            END,
            tier_id = ${c.tierId},
            test = ${testJson}::jsonb,
            test_id = CASE
              WHEN ${testJson}::jsonb IS NULL THEN NULL
              ELSE COALESCE(test_id, slug)
            END,
            draft = NULL,
            version = version + 1,
            updated_at = NOW(),
            updated_by = ${input.updatedBy}
          WHERE slug = ${slug}
            AND (${expected}::int IS NULL OR version = ${expected}::int)
          RETURNING ${sql(MANUAL_COLS)}
        `
      : await sql`
          UPDATE cms_manuals
          SET
            draft = ${JSON.stringify({
              ...c,
              savedAt: new Date().toISOString(),
              savedBy: input.updatedBy,
            })}::jsonb,
            version = version + 1,
            updated_at = NOW(),
            updated_by = ${input.updatedBy}
          WHERE slug = ${slug}
            AND (${expected}::int IS NULL OR version = ${expected}::int)
          RETURNING ${sql(MANUAL_COLS)}
        `) as ManualRow[];

    if (!rows[0]) {
      const current = await this.getManual(slug);
      if (!current) return { ok: false, reason: "not_found" } as SaveManualResult;
      return { ok: false, reason: "conflict", current } as SaveManualResult;
    }

    await sql`
      INSERT INTO cms_manual_revisions (manual_slug, title, markdown, saved_by)
      VALUES (${slug}, ${c.title}, ${c.markdown}, ${input.updatedBy})
    `;

    return { ok: true, manual: mapManual(rows[0]) } as SaveManualResult;
  },

  async discardDraft(slug: string, expectedVersion: number | null, updatedBy: string) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      UPDATE cms_manuals
      SET
        draft = NULL,
        version = version + 1,
        updated_at = NOW(),
        updated_by = ${updatedBy}
      WHERE slug = ${slug}
        AND (${expectedVersion}::int IS NULL OR version = ${expectedVersion}::int)
      RETURNING ${sql(MANUAL_COLS)}
    `) as ManualRow[];

    if (!rows[0]) {
      const current = await this.getManual(slug);
      if (!current) return { ok: false, reason: "not_found" } as SaveManualResult;
      return { ok: false, reason: "conflict", current } as SaveManualResult;
    }
    return { ok: true, manual: mapManual(rows[0]) } as SaveManualResult;
  },

  async deleteManual(slug: string) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      DELETE FROM cms_manuals
      WHERE slug = ${slug} AND is_core = FALSE
      RETURNING slug
    `) as { slug: string }[];
    return rows.length > 0;
  },

  async reorderManuals(tierId: string, slugs: string[]) {
    await ensureReady();
    const sql = getDb();
    await sql.begin(async (tx) => {
      for (const [index, slug] of slugs.entries()) {
        await tx`
          UPDATE cms_manuals
          SET sort_order = ${(index + 1) * 10}
          WHERE slug = ${slug} AND placement = 'tier' AND tier_id = ${tierId}
        `;
      }
    });
  },

  async listRevisions(slug: string) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT id, manual_slug, title, saved_at, saved_by
      FROM cms_manual_revisions
      WHERE manual_slug = ${slug}
      ORDER BY saved_at DESC, id DESC
      LIMIT 50
    `) as RevisionSummaryRow[];
    return rows.map(mapRevisionSummary);
  },

  async getRevision(slug: string, revisionId: number) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT id, manual_slug, title, markdown, saved_at, saved_by
      FROM cms_manual_revisions
      WHERE manual_slug = ${slug} AND id = ${revisionId}
      LIMIT 1
    `) as RevisionRow[];
    return rows[0] ? mapRevision(rows[0]) : null;
  },

  async listTabs() {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT id, title, sort_order, created_at, updated_at
      FROM cms_tabs
      ORDER BY sort_order ASC, created_at ASC
    `) as TabRow[];
    return rows.map(mapTab);
  },

  async createTab(input) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      INSERT INTO cms_tabs (id, title, sort_order)
      VALUES (${input.id}, ${input.title}, ${input.sortOrder})
      RETURNING id, title, sort_order, created_at, updated_at
    `) as TabRow[];
    return mapTab(rows[0]);
  },

  async renameTab(id, title) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      UPDATE cms_tabs SET title = ${title}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, title, sort_order, created_at, updated_at
    `) as TabRow[];
    return rows[0] ? mapTab(rows[0]) : null;
  },

  async deleteTab(id) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      DELETE FROM cms_tabs
      WHERE id = ${id}
        AND NOT EXISTS (SELECT 1 FROM cms_tiers WHERE tab_id = ${id})
      RETURNING id
    `) as { id: string }[];
    return rows.length > 0;
  },

  async reorderTabs(ids) {
    await ensureReady();
    const sql = getDb();
    await sql.begin(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx`UPDATE cms_tabs SET sort_order = ${(index + 1) * 10} WHERE id = ${id}`;
      }
    });
  },

  async listTiers() {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT ${sql(TIER_COLS)}
      FROM cms_tiers
      ORDER BY sort_order ASC, created_at ASC
    `) as TierRow[];
    return rows.map(mapTier);
  },

  async getTier(id: string) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT ${sql(TIER_COLS)}
      FROM cms_tiers
      WHERE id = ${id}
      LIMIT 1
    `) as TierRow[];
    return rows[0] ? mapTier(rows[0]) : null;
  },

  async createTier(input) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      INSERT INTO cms_tiers (
        id, tab_id, title, description, required_roles, grants_role, bot_roles,
        requires_in_game_confirmation, hidden, sort_order
      )
      VALUES (
        ${input.id}, ${input.tabId}, ${input.title}, ${input.description},
        ${JSON.stringify(input.requiredRoles)}::jsonb, ${input.grantsRole},
        ${JSON.stringify(input.botRoles)}::jsonb, ${input.requiresInGameConfirmation},
        ${input.hidden}, ${input.sortOrder}
      )
      RETURNING ${sql(TIER_COLS)}
    `) as TierRow[];
    return mapTier(rows[0]);
  },

  async updateTier(id: string, input: TierSettings) {
    await ensureReady();
    const sql = getDb();
    // Moving to another tab puts the card at the end of it.
    const rows = (await sql`
      UPDATE cms_tiers
      SET
        sort_order = CASE
          WHEN tab_id = ${input.tabId} THEN sort_order
          ELSE (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM cms_tiers WHERE tab_id = ${input.tabId})
        END,
        tab_id = ${input.tabId},
        title = ${input.title},
        description = ${input.description},
        required_roles = ${JSON.stringify(input.requiredRoles)}::jsonb,
        grants_role = ${input.grantsRole},
        bot_roles = ${JSON.stringify(input.botRoles)}::jsonb,
        requires_in_game_confirmation = ${input.requiresInGameConfirmation},
        hidden = ${input.hidden},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING ${sql(TIER_COLS)}
    `) as TierRow[];
    return rows[0] ? mapTier(rows[0]) : null;
  },

  async deleteTier(id: string) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      DELETE FROM cms_tiers
      WHERE id = ${id}
        AND NOT EXISTS (
          SELECT 1 FROM cms_manuals
          WHERE tier_id = ${id} OR draft->>'tierId' = ${id}
        )
      RETURNING id
    `) as { id: string }[];
    return rows.length > 0;
  },

  async reorderTiers(tabId, ids) {
    await ensureReady();
    const sql = getDb();
    await sql.begin(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx`
          UPDATE cms_tiers SET sort_order = ${(index + 1) * 10}
          WHERE id = ${id} AND tab_id = ${tabId}
        `;
      }
    });
  },
};

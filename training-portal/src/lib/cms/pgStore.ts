import { getDb } from "@/lib/db";
import {
  buildInitialSeed,
  type CmsCustomTier,
  type CmsManual,
  type CmsManualDraft,
  type CmsManualRevision,
  type CmsManualRevisionSummary,
  type CmsStore,
  type CreateManualInput,
  type ManualPlacement,
  type ManualStatus,
  type SaveManualInput,
  type SaveManualResult,
  type UpsertTierInput,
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
  is_core: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  updated_by: string | null;
  version: number;
  draft: CmsManualDraft | string | null;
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

interface TierRow {
  id: string;
  title: string;
  description: string;
  required_roles: string[] | string;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapManual(row: ManualRow): CmsManual {
  return {
    slug: row.slug,
    title: row.title,
    markdown: row.markdown,
    status: (row.status === "draft" ? "draft" : "published") as ManualStatus,
    placement: (row.placement === "unlisted" ? "unlisted" : "tier") as ManualPlacement,
    tierId: row.tier_id,
    sortOrder: Number(row.sort_order),
    testId: row.test_id,
    isCore: Boolean(row.is_core),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    updatedBy: row.updated_by,
    version: Number(row.version),
    draft:
      typeof row.draft === "string"
        ? (JSON.parse(row.draft) as CmsManualDraft)
        : (row.draft ?? null),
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

function mapTier(row: TierRow): CmsCustomTier {
  const roles = Array.isArray(row.required_roles)
    ? row.required_roles
    : typeof row.required_roles === "string"
      ? (JSON.parse(row.required_roles) as string[])
      : [];
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    requiredRoles: roles,
    sortOrder: Number(row.sort_order),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

let readyPromise: Promise<void> | null = null;

async function initSchemaAndSeed(): Promise<void> {
  const sql = getDb();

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

  // Added after the first release: pending drafts and a write counter for
  // conflict detection.
  await sql`
    ALTER TABLE cms_manuals
      ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS draft JSONB
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_cms_revisions_slug_saved
      ON cms_manual_revisions(manual_slug, saved_at DESC)
  `;

  const seed = buildInitialSeed();
  for (const m of seed.manuals) {
    const inserted = (await sql`
      INSERT INTO cms_manuals (
        slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, updated_by
      )
      VALUES (
        ${m.slug}, ${m.title}, ${m.markdown}, ${m.status}, ${m.placement},
        ${m.tierId}, ${m.sortOrder}, ${m.testId}, ${m.isCore}, ${m.updatedBy}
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
      SELECT slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, created_at, updated_at, updated_by, version, draft
      FROM cms_manuals
      ORDER BY sort_order ASC, created_at ASC
    `) as ManualRow[];
    return rows.map(mapManual);
  },

  async getManual(slug) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, created_at, updated_at, updated_by, version, draft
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
        slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, updated_by
      )
      VALUES (
        ${input.slug}, ${input.title}, ${input.markdown}, ${input.status},
        ${input.placement}, ${input.tierId}, ${input.sortOrder}, ${null}, ${false}, ${input.updatedBy}
      )
      RETURNING slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, created_at, updated_at, updated_by, version, draft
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

    // The version check is in the WHERE clause, so two saves racing each
    // other cannot both succeed.
    const rows = (input.target === "live"
      ? await sql`
          UPDATE cms_manuals
          SET
            title = ${c.title},
            markdown = ${c.markdown},
            status = ${input.status},
            placement = ${c.placement},
            tier_id = ${c.tierId},
            sort_order = ${c.sortOrder},
            draft = NULL,
            version = version + 1,
            updated_at = NOW(),
            updated_by = ${input.updatedBy}
          WHERE slug = ${slug}
            AND (${expected}::int IS NULL OR version = ${expected}::int)
          RETURNING slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, created_at, updated_at, updated_by, version, draft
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
          RETURNING slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, created_at, updated_at, updated_by, version, draft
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
      RETURNING slug, title, markdown, status, placement, tier_id, sort_order, test_id, is_core, created_at, updated_at, updated_by, version, draft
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

  async listCustomTiers() {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT id, title, description, required_roles, sort_order, created_at, updated_at
      FROM cms_tiers
      ORDER BY sort_order ASC, created_at ASC
    `) as TierRow[];
    return rows.map(mapTier);
  },

  async getCustomTier(id: string) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      SELECT id, title, description, required_roles, sort_order, created_at, updated_at
      FROM cms_tiers
      WHERE id = ${id}
      LIMIT 1
    `) as TierRow[];
    return rows[0] ? mapTier(rows[0]) : null;
  },

  async createCustomTier(input: UpsertTierInput & { id: string }) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      INSERT INTO cms_tiers (id, title, description, required_roles, sort_order)
      VALUES (
        ${input.id}, ${input.title}, ${input.description},
        ${JSON.stringify(input.requiredRoles)}::jsonb, ${input.sortOrder}
      )
      RETURNING id, title, description, required_roles, sort_order, created_at, updated_at
    `) as TierRow[];
    return mapTier(rows[0]);
  },

  async updateCustomTier(id: string, input: UpsertTierInput) {
    await ensureReady();
    const sql = getDb();
    const rows = (await sql`
      UPDATE cms_tiers
      SET
        title = ${input.title},
        description = ${input.description},
        required_roles = ${JSON.stringify(input.requiredRoles)}::jsonb,
        sort_order = ${input.sortOrder},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, title, description, required_roles, sort_order, created_at, updated_at
    `) as TierRow[];
    return rows[0] ? mapTier(rows[0]) : null;
  },

  async deleteCustomTier(id: string) {
    await ensureReady();
    const sql = getDb();
    await sql`
      UPDATE cms_manuals
      SET placement = 'unlisted', tier_id = NULL, version = version + 1, updated_at = NOW()
      WHERE tier_id = ${id}
    `;
    // A pending draft may still point at the deleted card.
    await sql`
      UPDATE cms_manuals
      SET draft = jsonb_set(jsonb_set(draft, '{placement}', '"unlisted"'), '{tierId}', 'null'),
          version = version + 1
      WHERE draft->>'tierId' = ${id}
    `;
    const rows = (await sql`
      DELETE FROM cms_tiers
      WHERE id = ${id}
      RETURNING id
    `) as { id: string }[];
    return rows.length > 0;
  },
};

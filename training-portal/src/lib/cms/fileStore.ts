import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildInitialSeed,
  buildSeedTabs,
  buildSeedTiers,
  seedTestFor,
  type CmsManual,
  type CmsManualRevision,
  type CmsStore,
  type CmsTab,
  type CmsTier,
  type CreateManualInput,
  type SaveManualInput,
  type SaveManualResult,
} from "./types";

interface FileDbShape {
  nextRevisionId: number;
  manuals: CmsManual[];
  revisions: CmsManualRevision[];
  tabs: CmsTab[];
  tiers: CmsTier[];
}

/** Shape of files written by earlier versions; most fields may be missing. */
interface LegacyFileDb {
  nextRevisionId?: number;
  manuals?: (Partial<CmsManual> & { slug: string })[];
  revisions?: CmsManualRevision[];
  tabs?: CmsTab[];
  tiers?: (Omit<CmsTier, "hidden"> & { hidden?: boolean })[];
  customTiers?: {
    id: string;
    title: string;
    description: string;
    requiredRoles: string[];
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
  }[];
}

const DATA_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), ".data");
const DATA_FILE = path.join(/* turbopackIgnore: true */ DATA_DIR, "cms.json");

let writeQueue: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

/** Brings a file from any earlier version up to the current shape. */
function upgrade(parsed: LegacyFileDb): FileDbShape {
  const now = new Date().toISOString();

  // Before tabs existed, the core cards lived in code and only custom
  // «Допы» cards were stored here.
  const tabs = parsed.tabs ?? buildSeedTabs(now);
  const storedTiers: (Omit<CmsTier, "hidden"> & { hidden?: boolean })[] = parsed.tiers ?? [
    ...buildSeedTiers(now),
    ...(parsed.customTiers ?? []).map((t) => ({
      ...t,
      tabId: "extras",
      grantsRole: null,
      botRoles: [],
      requiresInGameConfirmation: false,
    })),
  ];
  // Cards saved before hiding existed are visible.
  const tiers: CmsTier[] = storedTiers.map((t) => ({ ...t, hidden: t.hidden ?? false }));

  const manuals = (parsed.manuals ?? []).map((m): CmsManual => {
    const testId = m.testId ?? null;
    // `test` is undefined only in files from before tests were stored here;
    // a removed test is null and stays removed.
    const test = m.test === undefined ? seedTestFor(testId) : m.test;
    const draft = m.draft
      ? {
          title: m.draft.title,
          markdown: m.draft.markdown,
          placement: m.draft.placement,
          tierId: m.draft.tierId,
          test: m.draft.test === undefined ? test : m.draft.test,
          savedAt: m.draft.savedAt,
          savedBy: m.draft.savedBy,
        }
      : null;
    return {
      slug: m.slug,
      title: m.title ?? m.slug,
      markdown: m.markdown ?? "",
      status: m.status ?? "draft",
      placement: m.placement ?? "unlisted",
      tierId: m.tierId ?? null,
      sortOrder: m.sortOrder ?? 100,
      testId,
      test,
      isCore: m.isCore ?? false,
      createdAt: m.createdAt ?? now,
      updatedAt: m.updatedAt ?? now,
      updatedBy: m.updatedBy ?? null,
      version: m.version ?? 1,
      draft,
    };
  });

  return {
    nextRevisionId: parsed.nextRevisionId ?? 1,
    manuals,
    revisions: parsed.revisions ?? [],
    tabs,
    tiers,
  };
}

async function readDb(): Promise<FileDbShape> {
  let raw: string;
  try {
    raw = await readFile(DATA_FILE, "utf8");
  } catch {
    const seed = buildInitialSeed();
    const initial: FileDbShape = {
      nextRevisionId: seed.revisions.length + 1,
      manuals: seed.manuals,
      revisions: seed.revisions,
      tabs: seed.tabs,
      tiers: seed.tiers,
    };
    await writeDb(initial);
    return initial;
  }
  return upgrade(JSON.parse(raw) as LegacyFileDb);
}

async function writeDb(data: FileDbShape): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

const bySortOrder = <T extends { sortOrder: number; createdAt: string }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);

export const fileCmsStore: CmsStore = {
  async listManuals() {
    const db = await readDb();
    return [...db.manuals].sort(bySortOrder);
  },

  async getManual(slug: string) {
    const db = await readDb();
    return db.manuals.find((m) => m.slug === slug) ?? null;
  },

  async createManual(input: CreateManualInput) {
    return withLock(async () => {
      const db = await readDb();
      if (db.manuals.some((m) => m.slug === input.slug)) {
        throw new Error(`Manual "${input.slug}" already exists`);
      }
      const now = new Date().toISOString();
      const manual: CmsManual = {
        slug: input.slug,
        title: input.title,
        markdown: input.markdown,
        status: input.status,
        placement: input.placement,
        tierId: input.tierId,
        sortOrder: input.sortOrder,
        testId: input.test ? input.slug : null,
        test: input.test,
        isCore: false,
        createdAt: now,
        updatedAt: now,
        updatedBy: input.updatedBy,
        version: 1,
        draft: null,
      };
      db.manuals.push(manual);
      db.revisions.push({
        id: db.nextRevisionId++,
        manualSlug: manual.slug,
        title: manual.title,
        markdown: manual.markdown,
        savedAt: now,
        savedBy: input.updatedBy,
      });
      await writeDb(db);
      return manual;
    });
  },

  async saveManual(slug: string, input: SaveManualInput) {
    return withLock(async (): Promise<SaveManualResult> => {
      const db = await readDb();
      const idx = db.manuals.findIndex((m) => m.slug === slug);
      if (idx === -1) return { ok: false, reason: "not_found" };

      const existing = db.manuals[idx];
      if (input.expectedVersion !== null && existing.version !== input.expectedVersion) {
        return { ok: false, reason: "conflict", current: existing };
      }

      const now = new Date().toISOString();
      const c = input.content;
      const updated: CmsManual =
        input.target === "live"
          ? {
              ...existing,
              ...c,
              testId: c.test ? (existing.testId ?? slug) : null,
              sortOrder:
                c.tierId !== existing.tierId ? input.sortOrderIfMoved : existing.sortOrder,
              status: input.status,
              draft: null,
              version: existing.version + 1,
              updatedAt: now,
              updatedBy: input.updatedBy,
            }
          : {
              ...existing,
              draft: { ...c, savedAt: now, savedBy: input.updatedBy },
              version: existing.version + 1,
              updatedAt: now,
              updatedBy: input.updatedBy,
            };
      db.manuals[idx] = updated;
      db.revisions.push({
        id: db.nextRevisionId++,
        manualSlug: slug,
        title: c.title,
        markdown: c.markdown,
        savedAt: now,
        savedBy: input.updatedBy,
      });
      await writeDb(db);
      return { ok: true, manual: updated };
    });
  },

  async discardDraft(slug: string, expectedVersion: number | null, updatedBy: string) {
    return withLock(async (): Promise<SaveManualResult> => {
      const db = await readDb();
      const idx = db.manuals.findIndex((m) => m.slug === slug);
      if (idx === -1) return { ok: false, reason: "not_found" };

      const existing = db.manuals[idx];
      if (expectedVersion !== null && existing.version !== expectedVersion) {
        return { ok: false, reason: "conflict", current: existing };
      }

      const updated: CmsManual = {
        ...existing,
        draft: null,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
        updatedBy,
      };
      db.manuals[idx] = updated;
      await writeDb(db);
      return { ok: true, manual: updated };
    });
  },

  async deleteManual(slug: string) {
    return withLock(async () => {
      const db = await readDb();
      const target = db.manuals.find((m) => m.slug === slug);
      if (!target || target.isCore) return false;
      db.manuals = db.manuals.filter((m) => m.slug !== slug);
      db.revisions = db.revisions.filter((r) => r.manualSlug !== slug);
      await writeDb(db);
      return true;
    });
  },

  async reorderManuals(tierId: string, slugs: string[]) {
    await withLock(async () => {
      const db = await readDb();
      slugs.forEach((slug, index) => {
        const m = db.manuals.find(
          (x) => x.slug === slug && x.placement === "tier" && x.tierId === tierId,
        );
        if (m) m.sortOrder = (index + 1) * 10;
      });
      await writeDb(db);
    });
  },

  async listRevisions(slug: string) {
    const db = await readDb();
    return db.revisions
      .filter((r) => r.manualSlug === slug)
      .sort((a, b) => b.id - a.id)
      .slice(0, 50)
      .map(({ id, manualSlug, title, savedAt, savedBy }) => ({
        id,
        manualSlug,
        title,
        savedAt,
        savedBy,
      }));
  },

  async getRevision(slug: string, revisionId: number) {
    const db = await readDb();
    return (
      db.revisions.find((r) => r.manualSlug === slug && r.id === revisionId) ?? null
    );
  },

  async listTabs() {
    const db = await readDb();
    return [...db.tabs].sort(bySortOrder);
  },

  async createTab(input) {
    return withLock(async () => {
      const db = await readDb();
      if (db.tabs.some((t) => t.id === input.id)) {
        throw new Error(`Tab "${input.id}" already exists`);
      }
      const now = new Date().toISOString();
      const tab: CmsTab = { ...input, createdAt: now, updatedAt: now };
      db.tabs.push(tab);
      await writeDb(db);
      return tab;
    });
  },

  async renameTab(id, title) {
    return withLock(async () => {
      const db = await readDb();
      const tab = db.tabs.find((t) => t.id === id);
      if (!tab) return null;
      tab.title = title;
      tab.updatedAt = new Date().toISOString();
      await writeDb(db);
      return tab;
    });
  },

  async deleteTab(id) {
    return withLock(async () => {
      const db = await readDb();
      if (!db.tabs.some((t) => t.id === id)) return false;
      if (db.tiers.some((t) => t.tabId === id)) return false;
      db.tabs = db.tabs.filter((t) => t.id !== id);
      await writeDb(db);
      return true;
    });
  },

  async reorderTabs(ids) {
    await withLock(async () => {
      const db = await readDb();
      ids.forEach((id, index) => {
        const tab = db.tabs.find((t) => t.id === id);
        if (tab) tab.sortOrder = (index + 1) * 10;
      });
      await writeDb(db);
    });
  },

  async listTiers() {
    const db = await readDb();
    return [...db.tiers].sort(bySortOrder);
  },

  async getTier(id) {
    const db = await readDb();
    return db.tiers.find((t) => t.id === id) ?? null;
  },

  async createTier(input) {
    return withLock(async () => {
      const db = await readDb();
      if (db.tiers.some((t) => t.id === input.id)) {
        throw new Error(`Tier "${input.id}" already exists`);
      }
      const now = new Date().toISOString();
      const tier: CmsTier = { ...input, createdAt: now, updatedAt: now };
      db.tiers.push(tier);
      await writeDb(db);
      return tier;
    });
  },

  async updateTier(id, input) {
    return withLock(async () => {
      const db = await readDb();
      const idx = db.tiers.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const existing = db.tiers[idx];
      // Moving to another tab puts the card at the end of it.
      const sortOrder =
        input.tabId === existing.tabId
          ? existing.sortOrder
          : Math.max(
              0,
              ...db.tiers.filter((t) => t.tabId === input.tabId).map((t) => t.sortOrder),
            ) + 10;
      const updated: CmsTier = {
        ...existing,
        ...input,
        sortOrder,
        updatedAt: new Date().toISOString(),
      };
      db.tiers[idx] = updated;
      await writeDb(db);
      return updated;
    });
  },

  async deleteTier(id) {
    return withLock(async () => {
      const db = await readDb();
      if (!db.tiers.some((t) => t.id === id)) return false;
      const inUse = db.manuals.some((m) => m.tierId === id || m.draft?.tierId === id);
      if (inUse) return false;
      db.tiers = db.tiers.filter((t) => t.id !== id);
      await writeDb(db);
      return true;
    });
  },

  async reorderTiers(tabId, ids) {
    await withLock(async () => {
      const db = await readDb();
      ids.forEach((id, index) => {
        const tier = db.tiers.find((t) => t.id === id && t.tabId === tabId);
        if (tier) tier.sortOrder = (index + 1) * 10;
      });
      await writeDb(db);
    });
  },
};

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  buildInitialSeed,
  type CmsCustomTier,
  type CmsManual,
  type CmsManualRevision,
  type CmsStore,
  type CreateManualInput,
  type SaveManualInput,
  type SaveManualResult,
  type UpsertTierInput,
} from "./types";

interface FileDbShape {
  nextRevisionId: number;
  manuals: CmsManual[];
  revisions: CmsManualRevision[];
  customTiers: CmsCustomTier[];
}

const DATA_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), ".data");
const DATA_FILE = path.join(/* turbopackIgnore: true */ DATA_DIR, "cms.json");

let writeQueue: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

async function readDb(): Promise<FileDbShape> {
  try {
    const raw = await readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as FileDbShape;
    return {
      nextRevisionId: parsed.nextRevisionId ?? 1,
      // Files written before drafts and versions existed lack these fields.
      manuals: (parsed.manuals ?? []).map((m) => ({
        ...m,
        version: m.version ?? 1,
        draft: m.draft ?? null,
      })),
      revisions: parsed.revisions ?? [],
      customTiers: parsed.customTiers ?? [],
    };
  } catch {
    const seed = buildInitialSeed();
    const initial: FileDbShape = {
      nextRevisionId: seed.revisions.length + 1,
      manuals: seed.manuals,
      revisions: seed.revisions,
      customTiers: seed.customTiers,
    };
    await writeDb(initial);
    return initial;
  }
}

async function writeDb(data: FileDbShape): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

export const fileCmsStore: CmsStore = {
  async listManuals() {
    const db = await readDb();
    return [...db.manuals].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
    );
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
        testId: null,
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
      const updated: CmsManual =
        input.target === "live"
          ? {
              ...existing,
              ...input.content,
              status: input.status,
              draft: null,
              version: existing.version + 1,
              updatedAt: now,
              updatedBy: input.updatedBy,
            }
          : {
              ...existing,
              draft: { ...input.content, savedAt: now, savedBy: input.updatedBy },
              version: existing.version + 1,
              updatedAt: now,
              updatedBy: input.updatedBy,
            };
      db.manuals[idx] = updated;
      db.revisions.push({
        id: db.nextRevisionId++,
        manualSlug: slug,
        title: input.content.title,
        markdown: input.content.markdown,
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

  async listCustomTiers() {
    const db = await readDb();
    return [...db.customTiers].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
    );
  },

  async getCustomTier(id: string) {
    const db = await readDb();
    return db.customTiers.find((t) => t.id === id) ?? null;
  },

  async createCustomTier(input: UpsertTierInput & { id: string }) {
    return withLock(async () => {
      const db = await readDb();
      if (db.customTiers.some((t) => t.id === input.id)) {
        throw new Error(`Tier "${input.id}" already exists`);
      }
      const now = new Date().toISOString();
      const tier: CmsCustomTier = {
        id: input.id,
        title: input.title,
        description: input.description,
        requiredRoles: input.requiredRoles,
        sortOrder: input.sortOrder,
        createdAt: now,
        updatedAt: now,
      };
      db.customTiers.push(tier);
      await writeDb(db);
      return tier;
    });
  },

  async updateCustomTier(id: string, input: UpsertTierInput) {
    return withLock(async () => {
      const db = await readDb();
      const idx = db.customTiers.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const now = new Date().toISOString();
      const updated: CmsCustomTier = {
        ...db.customTiers[idx],
        title: input.title,
        description: input.description,
        requiredRoles: input.requiredRoles,
        sortOrder: input.sortOrder,
        updatedAt: now,
      };
      db.customTiers[idx] = updated;
      await writeDb(db);
      return updated;
    });
  },

  async deleteCustomTier(id: string) {
    return withLock(async () => {
      const db = await readDb();
      const exists = db.customTiers.some((t) => t.id === id);
      if (!exists) return false;
      db.customTiers = db.customTiers.filter((t) => t.id !== id);
      const now = new Date().toISOString();
      db.manuals = db.manuals.map((m) =>
        m.tierId === id
          ? {
              ...m,
              placement: "unlisted",
              tierId: null,
              draft: m.draft ? { ...m.draft, placement: "unlisted", tierId: null } : null,
              version: m.version + 1,
              updatedAt: now,
            }
          : m,
      );
      await writeDb(db);
      return true;
    });
  },
};

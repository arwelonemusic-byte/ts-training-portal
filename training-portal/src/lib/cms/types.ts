import { manualRegistry } from "@/data/manuals";
import { extrasProgression, trainingProgression } from "@/data/training";

export type ManualStatus = "draft" | "published";
export type ManualPlacement = "tier" | "unlisted";

/**
 * Unpublished edits to a published article. Players keep seeing the live
 * fields of CmsManual until the draft is published.
 */
export interface CmsManualDraft {
  title: string;
  markdown: string;
  placement: ManualPlacement;
  tierId: string | null;
  sortOrder: number;
  savedAt: string;
  savedBy: string | null;
}

export interface CmsManual {
  slug: string;
  title: string;
  markdown: string;
  status: ManualStatus;
  placement: ManualPlacement;
  tierId: string | null;
  sortOrder: number;
  testId: string | null;
  isCore: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
  /** Bumped on every write; the editor sends it back to detect conflicts. */
  version: number;
  /** Pending changes to a published article, or null. */
  draft: CmsManualDraft | null;
}

export interface CmsManualRevisionSummary {
  id: number;
  manualSlug: string;
  title: string;
  savedAt: string;
  savedBy: string | null;
}

export interface CmsManualRevision extends CmsManualRevisionSummary {
  markdown: string;
}

export interface CmsCustomTier {
  id: string;
  title: string;
  description: string;
  requiredRoles: string[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateManualInput {
  slug: string;
  title: string;
  markdown: string;
  status: ManualStatus;
  placement: ManualPlacement;
  tierId: string | null;
  sortOrder: number;
  updatedBy: string;
}

export interface ManualContent {
  title: string;
  markdown: string;
  placement: ManualPlacement;
  tierId: string | null;
  sortOrder: number;
}

/**
 * "live" writes the content to the article itself (with the given status) and
 * drops any pending draft. "draft" stores the content as pending changes and
 * leaves the live article and its status alone.
 */
export interface SaveManualInput {
  target: "live" | "draft";
  content: ManualContent;
  status: ManualStatus;
  /** The version the editor loaded; null skips the conflict check. */
  expectedVersion: number | null;
  updatedBy: string;
}

export type SaveManualResult =
  | { ok: true; manual: CmsManual }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "conflict"; current: CmsManual };

export interface UpsertTierInput {
  id?: string;
  title: string;
  description: string;
  requiredRoles: string[];
  sortOrder: number;
}

export interface CmsStore {
  listManuals(): Promise<CmsManual[]>;
  getManual(slug: string): Promise<CmsManual | null>;
  createManual(input: CreateManualInput): Promise<CmsManual>;
  saveManual(slug: string, input: SaveManualInput): Promise<SaveManualResult>;
  discardDraft(
    slug: string,
    expectedVersion: number | null,
    updatedBy: string,
  ): Promise<SaveManualResult>;
  deleteManual(slug: string): Promise<boolean>;

  listRevisions(slug: string): Promise<CmsManualRevisionSummary[]>;
  getRevision(slug: string, revisionId: number): Promise<CmsManualRevision | null>;

  listCustomTiers(): Promise<CmsCustomTier[]>;
  getCustomTier(id: string): Promise<CmsCustomTier | null>;
  createCustomTier(input: UpsertTierInput & { id: string }): Promise<CmsCustomTier>;
  updateCustomTier(id: string, input: UpsertTierInput): Promise<CmsCustomTier | null>;
  deleteCustomTier(id: string): Promise<boolean>;
}

export function buildInitialSeed(): {
  manuals: CmsManual[];
  revisions: CmsManualRevision[];
  customTiers: CmsCustomTier[];
} {
  const now = new Date().toISOString();
  const tierLookup = new Map<string, { tierId: string; sortOrder: number }>();

  for (const tier of [...trainingProgression, ...extrasProgression]) {
    tier.manuals.forEach((m, index) => {
      tierLookup.set(m.id, {
        tierId: tier.id,
        sortOrder: (index + 1) * 10,
      });
    });
  }

  const manuals: CmsManual[] = [];
  const revisions: CmsManualRevision[] = [];
  let revId = 1;

  for (const [slug, config] of Object.entries(manualRegistry)) {
    const loc = tierLookup.get(slug);
    const manual: CmsManual = {
      slug,
      title: config.title,
      markdown: config.markdown ?? "",
      status: "published",
      placement: loc ? "tier" : "unlisted",
      tierId: loc ? loc.tierId : null,
      sortOrder: loc ? loc.sortOrder : 100,
      testId: config.testId ?? null,
      isCore: true,
      createdAt: now,
      updatedAt: now,
      updatedBy: "system-seed",
      version: 1,
      draft: null,
    };
    manuals.push(manual);
    revisions.push({
      id: revId++,
      manualSlug: slug,
      title: manual.title,
      markdown: manual.markdown,
      savedAt: now,
      savedBy: "system-seed",
    });
  }

  return { manuals, revisions, customTiers: [] };
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

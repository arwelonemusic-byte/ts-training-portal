import { manualRegistry } from "@/data/manuals";
import { extrasProgression, trainingProgression } from "@/data/training";

export type ManualStatus = "draft" | "published";
export type ManualPlacement = "tier" | "unlisted";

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

export interface UpdateManualInput {
  title: string;
  markdown: string;
  status: ManualStatus;
  placement: ManualPlacement;
  tierId: string | null;
  sortOrder: number;
  updatedBy: string;
}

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
  updateManual(slug: string, input: UpdateManualInput): Promise<CmsManual | null>;
  deleteManual(slug: string): Promise<boolean>;

  listRevisions(slug: string): Promise<CmsManualRevisionSummary[]>;
  getRevision(slug: string, revisionId: number): Promise<CmsManualRevision | null>;
  restoreRevision(
    slug: string,
    revisionId: number,
    restoredBy: string,
  ): Promise<CmsManual | null>;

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

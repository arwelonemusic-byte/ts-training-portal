import { manualRegistry } from "@/data/manuals";
import { testRegistry } from "@/data/tests";
import { extrasProgression, trainingProgression } from "@/data/training";

export type ManualStatus = "draft" | "published";
export type ManualPlacement = "tier" | "unlisted";

export interface CmsTestQuestion {
  /** Stable within a test; players' answers are keyed by it. */
  id: number;
  question: string;
  options: { key: string; text: string }[];
  /** The right option of a single-answer question. */
  correctKey?: string;
  /**
   * A multiple-answer question: the player sees a hint and must pick exactly
   * the options in `correctKeys`. Absent on single-answer questions, so tests
   * saved before this existed stay valid.
   */
  multiple?: boolean;
  correctKeys?: string[];
}

/** A certification test attached to an article. Its title is the article's. */
export interface CmsTest {
  /** Number of correct answers needed to pass. */
  passThreshold: number;
  questions: CmsTestQuestion[];
}

/**
 * Unpublished edits to a published article. Players keep seeing the live
 * fields of CmsManual until the draft is published.
 */
export interface CmsManualDraft {
  title: string;
  markdown: string;
  placement: ManualPlacement;
  tierId: string | null;
  test: CmsTest | null;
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
  /** Position within its card. Changed from the article list, not the editor. */
  sortOrder: number;
  /** Key of the article's test results; set while the article has a test. */
  testId: string | null;
  test: CmsTest | null;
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

/** A tab on the home page («Основы», «Допы», ...). */
export interface CmsTab {
  id: string;
  title: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** A card (tier) inside a tab. Its articles reference it by tierId. */
export interface CmsTier {
  id: string;
  tabId: string;
  title: string;
  description: string;
  /** Discord role names a player needs to open the card. */
  requiredRoles: string[];
  /** Having this role marks the card as passed, e.g. "Rifleman". */
  grantsRole: string | null;
  /** Roles the bot assigns once every test in the card is passed. */
  botRoles: string[];
  requiresInGameConfirmation: boolean;
  /** Temporarily left out of the portal; its articles stay reachable by link. */
  hidden: boolean;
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
  test: CmsTest | null;
  updatedBy: string;
}

/** What the editor saves: everything that goes through draft → publish. */
export interface ManualContent {
  title: string;
  markdown: string;
  placement: ManualPlacement;
  tierId: string | null;
  test: CmsTest | null;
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
  /** Where the article goes when it moves to another card. */
  sortOrderIfMoved: number;
  updatedBy: string;
}

export type SaveManualResult =
  | { ok: true; manual: CmsManual }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "conflict"; current: CmsManual };

export interface TierSettings {
  tabId: string;
  title: string;
  description: string;
  requiredRoles: string[];
  grantsRole: string | null;
  botRoles: string[];
  requiresInGameConfirmation: boolean;
  hidden: boolean;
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
  /** Sets the order of a card's articles; slugs not in the card are ignored. */
  reorderManuals(tierId: string, slugs: string[]): Promise<void>;

  listRevisions(slug: string): Promise<CmsManualRevisionSummary[]>;
  getRevision(slug: string, revisionId: number): Promise<CmsManualRevision | null>;

  listTabs(): Promise<CmsTab[]>;
  createTab(input: { id: string; title: string; sortOrder: number }): Promise<CmsTab>;
  renameTab(id: string, title: string): Promise<CmsTab | null>;
  /** Refuses (returns false) while the tab still has cards. */
  deleteTab(id: string): Promise<boolean>;
  reorderTabs(ids: string[]): Promise<void>;

  listTiers(): Promise<CmsTier[]>;
  getTier(id: string): Promise<CmsTier | null>;
  createTier(input: TierSettings & { id: string; sortOrder: number }): Promise<CmsTier>;
  updateTier(id: string, input: TierSettings): Promise<CmsTier | null>;
  /** Refuses (returns false) while articles are placed in the card. */
  deleteTier(id: string): Promise<boolean>;
  /** Sets the order of a tab's cards; ids not in the tab are ignored. */
  reorderTiers(tabId: string, ids: string[]): Promise<void>;
}

/** The test shipped in src/data/tests for a seeded article, if any. */
export function seedTestFor(testId: string | null): CmsTest | null {
  if (!testId) return null;
  const config = testRegistry[testId];
  if (!config) return null;
  return {
    passThreshold: config.passThreshold,
    questions: config.questions.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options.map((o) => ({ key: o.key, text: o.text })),
      correctKey: q.correctKey,
    })),
  };
}

export function buildSeedTabs(now: string): CmsTab[] {
  return [
    { id: "basics", title: "Основы", sortOrder: 10, createdAt: now, updatedAt: now },
    { id: "extras", title: "Допы", sortOrder: 20, createdAt: now, updatedAt: now },
  ];
}

/** The cards that used to be hard-coded in src/data/training.ts. */
export function buildSeedTiers(now: string): CmsTier[] {
  const fromProgression = (
    tabId: string,
    tiers: typeof trainingProgression,
  ): CmsTier[] =>
    tiers.map((t, index) => ({
      id: t.id,
      tabId,
      title: t.title,
      description: t.description,
      requiredRoles: [...t.requiredRoles],
      grantsRole: t.grantsRole,
      botRoles: [...(t.botRoles ?? [])],
      requiresInGameConfirmation: t.requiresInGameConfirmation,
      hidden: false,
      sortOrder: (index + 1) * 10,
      createdAt: now,
      updatedAt: now,
    }));
  return [
    ...fromProgression("basics", trainingProgression),
    ...fromProgression("extras", extrasProgression),
  ];
}

export function buildInitialSeed(): {
  manuals: CmsManual[];
  revisions: CmsManualRevision[];
  tabs: CmsTab[];
  tiers: CmsTier[];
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
    const testId = config.testId ?? null;
    const manual: CmsManual = {
      slug,
      title: config.title,
      markdown: config.markdown ?? "",
      status: "published",
      placement: loc ? "tier" : "unlisted",
      tierId: loc ? loc.tierId : null,
      sortOrder: loc ? loc.sortOrder : 100,
      testId,
      test: seedTestFor(testId),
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

  return {
    manuals,
    revisions,
    tabs: buildSeedTabs(now),
    tiers: buildSeedTiers(now),
  };
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

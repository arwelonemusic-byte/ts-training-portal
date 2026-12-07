import { readdir } from "node:fs/promises";
import path from "node:path";
import type { Manual, RoleTier } from "@/data/training";
import { isDbConfigured } from "@/lib/db";
import { fileCmsStore } from "./fileStore";
import { pgCmsStore } from "./pgStore";
import type { CmsManual, CmsStore } from "./types";

export function getCmsStore(): CmsStore {
  if (isDbConfigured()) {
    return pgCmsStore;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("POSTGRES_URL is not configured in production");
  }
  return fileCmsStore;
}

function toPortalManual(m: CmsManual): Manual {
  const hasTest = Boolean(m.testId && m.test);
  return {
    id: m.slug,
    title: m.title,
    href: `/manual/${m.slug}`,
    testHref: hasTest ? `/test/${m.testId}` : null,
    testId: hasTest ? m.testId : null,
  };
}

export interface CatalogTab {
  id: string;
  title: string;
  tiers: RoleTier[];
}

/**
 * The home page as players see it: tabs, their cards in order, and each
 * card's published articles in order. A hidden card, and one with no
 * published article and no description, is left out, and so is a tab left
 * with no cards.
 */
export async function getMergedCatalog(options?: {
  includeDrafts?: boolean;
}): Promise<{ tabs: CatalogTab[] }> {
  const includeDrafts = options?.includeDrafts ?? false;
  const store = getCmsStore();
  const [allManuals, tabs, tiers] = await Promise.all([
    store.listManuals(),
    store.listTabs(),
    store.listTiers(),
  ]);

  const visibleManuals = includeDrafts
    ? allManuals
    : allManuals.filter((m) => m.status === "published");

  // listManuals() is already in card order.
  const byTier = new Map<string, Manual[]>();
  for (const m of visibleManuals) {
    if (m.placement === "tier" && m.tierId) {
      const arr = byTier.get(m.tierId) ?? [];
      arr.push(toPortalManual(m));
      byTier.set(m.tierId, arr);
    }
  }

  return {
    tabs: tabs.map((tab) => ({
      id: tab.id,
      title: tab.title,
      tiers: tiers
        .filter((t) => t.tabId === tab.id && (includeDrafts || !t.hidden))
        .map(
          (t): RoleTier => ({
            id: t.id,
            title: t.title,
            description: t.description,
            requiredRoles: t.requiredRoles,
            grantsRole: t.grantsRole,
            botRoles: t.botRoles,
            requiresInGameConfirmation: t.requiresInGameConfirmation,
            manuals: byTier.get(t.id) ?? [],
          }),
        )
        .filter(
          (t) => includeDrafts || t.manuals.length > 0 || t.description.trim() !== "",
        ),
    }))
      // A tab with nothing to show is left out too.
      .filter((tab) => includeDrafts || tab.tiers.length > 0),
  };
}

/** The article whose test has this id, if it has one. */
export async function getManualByTestId(testId: string): Promise<CmsManual | null> {
  const manuals = await getCmsStore().listManuals();
  return manuals.find((m) => m.testId === testId && m.test) ?? null;
}

/** Next sort order at the end of a card. */
export async function nextSortOrderInTier(tierId: string | null): Promise<number> {
  if (!tierId) return 100;
  const manuals = await getCmsStore().listManuals();
  const inTier = manuals.filter((m) => m.placement === "tier" && m.tierId === tierId);
  return Math.max(0, ...inTier.map((m) => m.sortOrder)) + 10;
}

export async function listAvailableAnimations(): Promise<string[]> {
  try {
    const dir = path.join(/* turbopackIgnore: true */ process.cwd(), "public", "animations");
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".gif"))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

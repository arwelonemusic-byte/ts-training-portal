import { readdir } from "node:fs/promises";
import path from "node:path";
import {
  extrasProgression,
  trainingProgression,
  type Manual,
  type RoleTier,
} from "@/data/training";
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
  return {
    id: m.slug,
    title: m.title,
    href: `/manual/${m.slug}`,
    testHref: m.testId ? `/test/${m.testId}` : null,
    testId: m.testId,
  };
}

export interface CoreTierMeta {
  id: string;
  title: string;
  group: "basics" | "extras";
}

export function getCoreTierMetas(): CoreTierMeta[] {
  return [
    ...trainingProgression.map((t) => ({
      id: t.id,
      title: t.title,
      group: "basics" as const,
    })),
    ...extrasProgression.map((t) => ({
      id: t.id,
      title: t.title,
      group: "extras" as const,
    })),
  ];
}

export async function getMergedCatalog(options?: {
  includeDrafts?: boolean;
}): Promise<{ basics: RoleTier[]; extras: RoleTier[] }> {
  const includeDrafts = options?.includeDrafts ?? false;
  const store = getCmsStore();
  const [allManuals, customTiers] = await Promise.all([
    store.listManuals(),
    store.listCustomTiers(),
  ]);

  const visibleManuals = includeDrafts
    ? allManuals
    : allManuals.filter((m) => m.status === "published");

  const byTier = new Map<string, CmsManual[]>();
  for (const m of visibleManuals) {
    if (m.placement === "tier" && m.tierId) {
      const arr = byTier.get(m.tierId) ?? [];
      arr.push(m);
      byTier.set(m.tierId, arr);
    }
  }

  for (const arr of byTier.values()) {
    arr.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }

  const mergeStaticTier = (tier: RoleTier): RoleTier => {
    const cmsList = byTier.get(tier.id) ?? [];
    return {
      ...tier,
      manuals: cmsList.map(toPortalManual),
    };
  };

  const basics = trainingProgression.map(mergeStaticTier);

  const staticExtras = extrasProgression.map(mergeStaticTier);
  const dynamicExtras: RoleTier[] = customTiers
    .map((t) => {
      const manuals = (byTier.get(t.id) ?? []).map(toPortalManual);
      return {
        id: t.id,
        title: t.title,
        description: t.description,
        requiredRoles: t.requiredRoles,
        grantsRole: null,
        requiresInGameConfirmation: false,
        manuals,
      } satisfies RoleTier;
    })
    .filter((t) => includeDrafts || t.manuals.length > 0);

  return {
    basics,
    extras: [...staticExtras, ...dynamicExtras],
  };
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

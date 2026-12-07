// Server-side helpers for the admin structure API: tabs and cards.
import { getKnownRoleNames } from "@/lib/auth/discord";
import { AVAILABLE_DISCORD_ROLES, transliterateToSlug } from "./slug";
import type { CmsStore, TierSettings } from "./types";
import { isValidSlug } from "./types";

/** Roles offered in the card settings: the Discord role map, the defaults,
 *  and any role a card already uses. */
export async function listRoleChoices(store: CmsStore): Promise<string[]> {
  const tiers = await store.listTiers();
  const used = tiers.flatMap((t) => [
    ...t.requiredRoles,
    ...t.botRoles,
    ...(t.grantsRole ? [t.grantsRole] : []),
  ]);
  const all = new Set<string>([...AVAILABLE_DISCORD_ROLES, ...getKnownRoleNames(), ...used]);
  return [...all].sort((a, b) => a.localeCompare(b));
}

function roleList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names = value
    .filter((r): r is string => typeof r === "string")
    .map((r) => r.trim())
    .filter(Boolean);
  return [...new Set(names)].slice(0, 30);
}

export type TierSettingsCheck =
  | { ok: true; settings: TierSettings }
  | { ok: false; error: string };

export async function parseTierSettings(
  store: CmsStore,
  body: unknown,
): Promise<TierSettingsCheck> {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = typeof b.title === "string" ? b.title.trim() : "";
  if (!title) return { ok: false, error: "Укажите название карточки" };

  const tabId = typeof b.tabId === "string" ? b.tabId : "";
  const tabs = await store.listTabs();
  if (!tabs.some((t) => t.id === tabId)) {
    return { ok: false, error: "Выберите вкладку для карточки" };
  }

  const grantsRole = typeof b.grantsRole === "string" ? b.grantsRole.trim() : "";
  return {
    ok: true,
    settings: {
      tabId,
      title,
      description: typeof b.description === "string" ? b.description.trim() : "",
      requiredRoles: roleList(b.requiredRoles),
      grantsRole: grantsRole || null,
      botRoles: roleList(b.botRoles),
      requiresInGameConfirmation: b.requiresInGameConfirmation === true,
      hidden: b.hidden === true,
    },
  };
}

/** A free id derived from a title, e.g. "Медицина" → "meditsina", "meditsina-2". */
export function uniqueId(title: string, taken: Set<string>, fallbackPrefix: string): string {
  const base = transliterateToSlug(title) || `${fallbackPrefix}-${Date.now()}`;
  let id = isValidSlug(base) ? base : `${fallbackPrefix}-${Date.now()}`;
  let suffix = 2;
  while (taken.has(id)) {
    id = `${base}-${suffix++}`.slice(0, 63);
  }
  return id;
}

/** Ids parsed from a reorder request body `{ ids: string[] }`. */
export function parseIdList(body: unknown): string[] | null {
  const ids = (body as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids) || !ids.every((x) => typeof x === "string")) return null;
  return ids as string[];
}

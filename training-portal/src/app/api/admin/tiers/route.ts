import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";
import { parseTierSettings, uniqueId } from "@/lib/cms/structure";

export const dynamic = "force-dynamic";

/** Creates a card at the end of its tab. Takes effect immediately. */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const store = getCmsStore();
  const parsed = await parseTierSettings(store, await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const tiers = await store.listTiers();
  const id = uniqueId(parsed.settings.title, new Set(tiers.map((t) => t.id)), "card");
  const inTab = tiers.filter((t) => t.tabId === parsed.settings.tabId);
  const tier = await store.createTier({
    ...parsed.settings,
    id,
    sortOrder: Math.max(0, ...inTab.map((t) => t.sortOrder)) + 10,
  });

  return NextResponse.json({ tier }, { status: 201 });
}

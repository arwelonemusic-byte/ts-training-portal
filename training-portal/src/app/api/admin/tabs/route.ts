import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";
import { uniqueId } from "@/lib/cms/structure";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  return NextResponse.json({ tabs: await getCmsStore().listTabs() });
}

/** Creates a tab after the existing ones. Takes effect immediately; an empty
 *  tab is not shown to players until it has a visible card. */
export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "Укажите название вкладки" }, { status: 400 });
  }

  const store = getCmsStore();
  const tabs = await store.listTabs();
  const tab = await store.createTab({
    id: uniqueId(title, new Set(tabs.map((t) => t.id)), "tab"),
    title,
    sortOrder: Math.max(0, ...tabs.map((t) => t.sortOrder)) + 10,
  });
  return NextResponse.json({ tab }, { status: 201 });
}

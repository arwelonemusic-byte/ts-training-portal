import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";
import { parseIdList } from "@/lib/cms/structure";

export const dynamic = "force-dynamic";

/** Sets the order of the tabs: `{ ids: [tabId, ...] }`. */
export async function PUT(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const ids = parseIdList(await request.json().catch(() => null));
  if (!ids) {
    return NextResponse.json({ error: "Некорректный порядок" }, { status: 400 });
  }
  await getCmsStore().reorderTabs(ids);
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";
import { parseIdList } from "@/lib/cms/structure";

export const dynamic = "force-dynamic";

/** Sets the order of a card's articles: `{ ids: [slug, ...] }`. */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const ids = parseIdList(await request.json().catch(() => null));
  if (!ids) {
    return NextResponse.json({ error: "Некорректный порядок" }, { status: 400 });
  }
  const store = getCmsStore();
  if (!(await store.getTier(id))) {
    return NextResponse.json({ error: "Карточка не найдена" }, { status: 404 });
  }
  await store.reorderManuals(id, ids);
  return NextResponse.json({ ok: true });
}

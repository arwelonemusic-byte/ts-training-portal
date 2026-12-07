import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

/** Renames a tab: `{ title }`. */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "Укажите название вкладки" }, { status: 400 });
  }
  const tab = await getCmsStore().renameTab(id, title);
  if (!tab) {
    return NextResponse.json({ error: "Вкладка не найдена" }, { status: 404 });
  }
  return NextResponse.json({ tab });
}

/** Deletes an empty tab. */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const store = getCmsStore();
  const tabs = await store.listTabs();
  if (!tabs.some((t) => t.id === id)) {
    return NextResponse.json({ error: "Вкладка не найдена" }, { status: 404 });
  }
  if (tabs.length === 1) {
    return NextResponse.json({ error: "Нельзя удалить последнюю вкладку" }, { status: 409 });
  }
  const ok = await store.deleteTab(id);
  if (!ok) {
    return NextResponse.json(
      { error: "Во вкладке есть карточки. Перенесите или удалите их, затем удалите вкладку." },
      { status: 409 },
    );
  }
  return NextResponse.json({ ok: true });
}

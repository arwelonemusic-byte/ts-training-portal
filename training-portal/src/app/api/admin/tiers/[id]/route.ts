import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";
import { parseTierSettings } from "@/lib/cms/structure";

export const dynamic = "force-dynamic";

/** Updates a card's settings, roles included. Takes effect immediately. */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const store = getCmsStore();
  const parsed = await parseTierSettings(store, await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const tier = await store.updateTier(id, parsed.settings);
  if (!tier) {
    return NextResponse.json({ error: "Карточка не найдена" }, { status: 404 });
  }
  return NextResponse.json({ tier });
}

/** Deletes an empty card. A card with articles must be emptied first. */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const store = getCmsStore();
  if (!(await store.getTier(id))) {
    return NextResponse.json({ error: "Карточка не найдена" }, { status: 404 });
  }
  const ok = await store.deleteTier(id);
  if (!ok) {
    return NextResponse.json(
      { error: "В карточке есть статьи. Перенесите или удалите их, затем удалите карточку." },
      { status: 409 },
    );
  }
  return NextResponse.json({ ok: true });
}

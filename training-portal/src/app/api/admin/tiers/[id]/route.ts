import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const store = getCmsStore();
  const existing = await store.getCustomTier(id);
  if (!existing) {
    return NextResponse.json({ error: "Карточка не найдена" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    description?: string;
    requiredRoles?: string[];
    sortOrder?: number;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const title = (body.title ?? "").trim();
  if (!title) {
    return NextResponse.json(
      { error: "Укажите название карточки" },
      { status: 400 },
    );
  }

  const tier = await store.updateCustomTier(id, {
    title,
    description: (body.description ?? "").trim(),
    requiredRoles: Array.isArray(body.requiredRoles)
      ? body.requiredRoles.filter((r): r is string => typeof r === "string")
      : existing.requiredRoles,
    sortOrder: Number.isFinite(body.sortOrder)
      ? Number(body.sortOrder)
      : existing.sortOrder,
  });

  return NextResponse.json({ tier });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await params;
  const store = getCmsStore();
  const ok = await store.deleteCustomTier(id);
  if (!ok) {
    return NextResponse.json({ error: "Карточка не найдена" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

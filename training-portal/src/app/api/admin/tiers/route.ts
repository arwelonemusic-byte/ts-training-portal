import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore, getCoreTierMetas } from "@/lib/cms/store";
import { isValidSlug } from "@/lib/cms/types";
import { transliterateToSlug } from "@/lib/cms/slug";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const body = (await request.json().catch(() => null)) as {
    id?: string;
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

  const store = getCmsStore();
  const existingCustom = await store.listCustomTiers();
  const coreIds = new Set(getCoreTierMetas().map((t) => t.id));

  let id = (body.id ?? "").trim().toLowerCase();
  if (!id) {
    id = transliterateToSlug(title) || `extra-${Date.now()}`;
  }
  if (!isValidSlug(id)) {
    return NextResponse.json(
      { error: "Некорректный идентификатор карточки (a-z, 0-9, дефис)" },
      { status: 400 },
    );
  }
  if (coreIds.has(id) || existingCustom.some((t) => t.id === id)) {
    return NextResponse.json(
      { error: `Карточка с ID "${id}" уже существует` },
      { status: 409 },
    );
  }

  const tier = await store.createCustomTier({
    id,
    title,
    description: (body.description ?? "").trim(),
    requiredRoles: Array.isArray(body.requiredRoles)
      ? body.requiredRoles.filter((r): r is string => typeof r === "string")
      : [],
    sortOrder: Number.isFinite(body.sortOrder)
      ? Number(body.sortOrder)
      : 100 + existingCustom.length * 10,
  });

  return NextResponse.json({ tier }, { status: 201 });
}

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  getCmsStore,
  getCoreTierMetas,
  listAvailableAnimations,
} from "@/lib/cms/store";
import { isValidSlug, type ManualPlacement, type ManualStatus } from "@/lib/cms/types";
import { RESERVED_SLUGS, transliterateToSlug } from "@/lib/cms/slug";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const store = getCmsStore();
  const [manuals, customTiers, animations] = await Promise.all([
    store.listManuals(),
    store.listCustomTiers(),
    listAvailableAnimations(),
  ]);

  return NextResponse.json({
    manuals,
    customTiers,
    coreTiers: getCoreTierMetas(),
    animations,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const body = (await request.json().catch(() => null)) as {
    slug?: string;
    title?: string;
    markdown?: string;
    status?: string;
    placement?: string;
    tierId?: string | null;
    sortOrder?: number;
    newTier?: {
      id?: string;
      title?: string;
      description?: string;
      requiredRoles?: string[];
      sortOrder?: number;
    };
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const title = (body.title ?? "").trim();
  const slug = (body.slug ?? "").trim().toLowerCase();
  if (!title) {
    return NextResponse.json({ error: "Укажите заголовок статьи" }, { status: 400 });
  }
  if (!isValidSlug(slug) || RESERVED_SLUGS.has(slug)) {
    return NextResponse.json(
      {
        error:
          "Slug должен содержать 2–63 символа (латиница a–z, цифры 0–9 и дефис) и не быть 'new'",
      },
      { status: 400 },
    );
  }

  const store = getCmsStore();
  const existing = await store.getManual(slug);
  if (existing) {
    return NextResponse.json(
      { error: `Статья со slug "${slug}" уже существует` },
      { status: 409 },
    );
  }

  const status: ManualStatus = body.status === "published" ? "published" : "draft";
  let placement: ManualPlacement = body.placement === "unlisted" ? "unlisted" : "tier";
  let tierId = body.tierId ? body.tierId.trim() : null;
  const sortOrder = Number.isFinite(body.sortOrder) ? Number(body.sortOrder) : 100;

  let createdTier = null;
  if (body.newTier && body.newTier.title?.trim()) {
    const tierTitle = body.newTier.title.trim();
    const candidateId = (body.newTier.id?.trim() || transliterateToSlug(tierTitle) || `extra-${Date.now()}`).toLowerCase();
    if (!isValidSlug(candidateId)) {
      return NextResponse.json(
        { error: "Некорректный идентификатор новой карточки" },
        { status: 400 },
      );
    }

    const coreIds = new Set(getCoreTierMetas().map((t) => t.id));
    const existingCustom = await store.listCustomTiers();
    let finalTierId = candidateId;
    let suffix = 2;
    while (coreIds.has(finalTierId) || existingCustom.some((t) => t.id === finalTierId)) {
      finalTierId = `${candidateId}-${suffix++}`.slice(0, 62);
    }

    createdTier = await store.createCustomTier({
      id: finalTierId,
      title: tierTitle,
      description: (body.newTier.description ?? "").trim(),
      requiredRoles: Array.isArray(body.newTier.requiredRoles)
        ? body.newTier.requiredRoles.filter((r): r is string => typeof r === "string")
        : [],
      sortOrder: Number.isFinite(body.newTier.sortOrder)
        ? Number(body.newTier.sortOrder)
        : 100 + existingCustom.length * 10,
    });
    placement = "tier";
    tierId = createdTier.id;
  } else if (placement === "tier") {
    const validTierIds = new Set([
      ...getCoreTierMetas().map((t) => t.id),
      ...(await store.listCustomTiers()).map((t) => t.id),
    ]);
    if (!tierId || !validTierIds.has(tierId)) {
      return NextResponse.json(
        { error: "Выберите существующий раздел или создайте новую карточку «Допы»" },
        { status: 400 },
      );
    }
  } else {
    tierId = null;
  }

  const manual = await store.createManual({
    slug,
    title,
    markdown: body.markdown ?? "",
    status,
    placement,
    tierId,
    sortOrder,
    updatedBy: auth.actor.displayName,
  });

  return NextResponse.json({ manual, createdTier }, { status: 201 });
}

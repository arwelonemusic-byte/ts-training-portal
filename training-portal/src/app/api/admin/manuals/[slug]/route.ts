import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  getCmsStore,
  getCoreTierMetas,
  listAvailableAnimations,
} from "@/lib/cms/store";
import type { ManualPlacement, ManualStatus } from "@/lib/cms/types";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { slug } = await params;
  const store = getCmsStore();
  const manual = await store.getManual(slug);
  if (!manual) {
    return NextResponse.json({ error: "Статья не найдена" }, { status: 404 });
  }

  const [revisions, customTiers, animations] = await Promise.all([
    store.listRevisions(slug),
    store.listCustomTiers(),
    listAvailableAnimations(),
  ]);

  return NextResponse.json({
    manual,
    revisions,
    customTiers,
    coreTiers: getCoreTierMetas(),
    animations,
  });
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { slug } = await params;
  const store = getCmsStore();
  const existing = await store.getManual(slug);
  if (!existing) {
    return NextResponse.json({ error: "Статья не найдена" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    markdown?: string;
    status?: string;
    placement?: string;
    tierId?: string | null;
    sortOrder?: number;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const title = (body.title ?? "").trim();
  if (!title) {
    return NextResponse.json({ error: "Укажите заголовок статьи" }, { status: 400 });
  }

  const status: ManualStatus = body.status === "draft" ? "draft" : "published";
  const placement: ManualPlacement =
    body.placement === "unlisted" ? "unlisted" : "tier";
  let tierId = body.tierId ? body.tierId.trim() : null;
  const sortOrder = Number.isFinite(body.sortOrder)
    ? Number(body.sortOrder)
    : existing.sortOrder;

  if (placement === "tier") {
    const validTierIds = new Set([
      ...getCoreTierMetas().map((t) => t.id),
      ...(await store.listCustomTiers()).map((t) => t.id),
    ]);
    if (!tierId || !validTierIds.has(tierId)) {
      return NextResponse.json(
        { error: "Указан несуществующий раздел" },
        { status: 400 },
      );
    }
  } else {
    tierId = null;
  }

  const manual = await store.updateManual(slug, {
    title,
    markdown: body.markdown ?? "",
    status,
    placement,
    tierId,
    sortOrder,
    updatedBy: auth.actor.displayName,
  });

  if (!manual) {
    return NextResponse.json({ error: "Статья не найдена" }, { status: 404 });
  }

  const revisions = await store.listRevisions(slug);
  return NextResponse.json({ manual, revisions });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { slug } = await params;
  const store = getCmsStore();
  const existing = await store.getManual(slug);
  if (!existing) {
    return NextResponse.json({ error: "Статья не найдена" }, { status: 404 });
  }
  if (existing.isCore) {
    return NextResponse.json(
      { error: "Базовые пособия нельзя удалить (можно скрыть как черновик)" },
      { status: 400 },
    );
  }

  const ok = await store.deleteManual(slug);
  if (!ok) {
    return NextResponse.json({ error: "Не удалось удалить статью" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

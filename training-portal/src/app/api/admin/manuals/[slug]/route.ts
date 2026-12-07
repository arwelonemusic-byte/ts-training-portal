import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  getCmsStore,
  listAvailableAnimations,
  nextSortOrderInTier,
} from "@/lib/cms/store";
import { checkTest } from "@/lib/cms/testValidation";
import type { CmsManual, ManualPlacement, ManualStatus } from "@/lib/cms/types";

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

  const [revisions, tabs, tiers, animations] = await Promise.all([
    store.listRevisions(slug),
    store.listTabs(),
    store.listTiers(),
    listAvailableAnimations(),
  ]);

  return NextResponse.json({ manual, revisions, tabs, tiers, animations });
}

type SaveAction = "save" | "publish" | "unpublish" | "discard";

function conflictResponse(current: CmsManual) {
  return NextResponse.json(
    {
      error: "Статью изменили, пока вы её редактировали",
      conflict: {
        updatedAt: current.updatedAt,
        updatedBy: current.updatedBy,
      },
    },
    { status: 409 },
  );
}

/**
 * Saves an article. `action` decides where the content goes:
 * - save: a draft article is updated in place; a published one keeps its
 *   live text and stores the content as pending changes.
 * - publish: the content becomes the live article.
 * - unpublish: the content is saved and the article is hidden from players.
 * - discard: pending changes to a published article are dropped.
 * `baseVersion` is the version the editor loaded; if someone saved since,
 * the request fails with 409 unless `force` is set.
 */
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
    action?: string;
    baseVersion?: number;
    force?: boolean;
    title?: string;
    markdown?: string;
    placement?: string;
    tierId?: string | null;
    test?: unknown;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const action: SaveAction | null =
    body.action === "save" ||
    body.action === "publish" ||
    body.action === "unpublish" ||
    body.action === "discard"
      ? body.action
      : null;
  if (!action) {
    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  }

  let expectedVersion: number | null = null;
  if (!body.force) {
    if (!Number.isInteger(body.baseVersion)) {
      return NextResponse.json(
        { error: "Не указана версия статьи" },
        { status: 400 },
      );
    }
    expectedVersion = Number(body.baseVersion);
  }

  const actor = auth.actor.displayName;

  if (action === "discard") {
    const result = await store.discardDraft(slug, expectedVersion, actor);
    if (!result.ok) {
      return result.reason === "conflict"
        ? conflictResponse(result.current)
        : NextResponse.json({ error: "Статья не найдена" }, { status: 404 });
    }
    const revisions = await store.listRevisions(slug);
    return NextResponse.json({ manual: result.manual, revisions });
  }

  const title = (body.title ?? "").trim();
  if (!title) {
    return NextResponse.json({ error: "Укажите заголовок статьи" }, { status: 400 });
  }

  const placement: ManualPlacement =
    body.placement === "unlisted" ? "unlisted" : "tier";
  let tierId = body.tierId ? body.tierId.trim() : null;
  const test = checkTest(body.test);
  if (!test.ok) {
    return NextResponse.json({ error: test.error }, { status: 400 });
  }

  if (placement === "tier") {
    const tiers = await store.listTiers();
    if (!tierId || !tiers.some((t) => t.id === tierId)) {
      return NextResponse.json(
        { error: "Указан несуществующий раздел" },
        { status: 400 },
      );
    }
  } else {
    tierId = null;
  }

  const content = {
    title,
    markdown: body.markdown ?? "",
    placement,
    tierId,
    test: test.test,
  };

  let target: "live" | "draft" = "live";
  let status: ManualStatus = existing.status;
  if (action === "publish") {
    status = "published";
  } else if (action === "unpublish") {
    status = "draft";
  } else if (existing.status === "published") {
    target = "draft";
  }

  const result = await store.saveManual(slug, {
    target,
    content,
    status,
    expectedVersion,
    // Only used when the article moves to another card.
    sortOrderIfMoved: await nextSortOrderInTier(tierId),
    updatedBy: actor,
  });

  if (!result.ok) {
    return result.reason === "conflict"
      ? conflictResponse(result.current)
      : NextResponse.json({ error: "Статья не найдена" }, { status: 404 });
  }

  const revisions = await store.listRevisions(slug);
  return NextResponse.json({ manual: result.manual, revisions });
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
      { error: "Базовые пособия нельзя удалить (можно снять с публикации)" },
      { status: 400 },
    );
  }

  const ok = await store.deleteManual(slug);
  if (!ok) {
    return NextResponse.json({ error: "Не удалось удалить статью" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

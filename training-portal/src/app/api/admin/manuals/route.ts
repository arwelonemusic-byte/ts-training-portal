import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  getCmsStore,
  listAvailableAnimations,
  nextSortOrderInTier,
} from "@/lib/cms/store";
import { isValidSlug, type ManualPlacement, type ManualStatus } from "@/lib/cms/types";
import { RESERVED_SLUGS } from "@/lib/cms/slug";
import { checkTest } from "@/lib/cms/testValidation";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const store = getCmsStore();
  const [manuals, tabs, tiers, animations] = await Promise.all([
    store.listManuals(),
    store.listTabs(),
    store.listTiers(),
    listAvailableAnimations(),
  ]);

  return NextResponse.json({ manuals, tabs, tiers, animations });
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
    test?: unknown;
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
          "Адрес страницы: 2–63 символа, латиница a–z, цифры и дефис (и не «new»)",
      },
      { status: 400 },
    );
  }

  const test = checkTest(body.test);
  if (!test.ok) {
    return NextResponse.json({ error: test.error }, { status: 400 });
  }

  const store = getCmsStore();
  if (await store.getManual(slug)) {
    return NextResponse.json(
      { error: `Статья с адресом «${slug}» уже существует` },
      { status: 409 },
    );
  }

  const status: ManualStatus = body.status === "published" ? "published" : "draft";
  const placement: ManualPlacement = body.placement === "unlisted" ? "unlisted" : "tier";
  let tierId = placement === "tier" && body.tierId ? body.tierId.trim() : null;

  if (placement === "tier") {
    const tiers = await store.listTiers();
    if (!tierId || !tiers.some((t) => t.id === tierId)) {
      return NextResponse.json({ error: "Выберите карточку для статьи" }, { status: 400 });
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
    sortOrder: await nextSortOrderInTier(tierId),
    test: test.test,
    updatedBy: auth.actor.displayName,
  });

  return NextResponse.json({ manual }, { status: 201 });
}

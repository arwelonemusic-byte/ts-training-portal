import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { slug, id } = await params;
  const revisionId = Number(id);
  if (!Number.isInteger(revisionId) || revisionId <= 0) {
    return NextResponse.json({ error: "Некорректный ID версии" }, { status: 400 });
  }

  const store = getCmsStore();
  const manual = await store.restoreRevision(
    slug,
    revisionId,
    auth.actor.displayName,
  );
  if (!manual) {
    return NextResponse.json(
      { error: "Статья или версия не найдена" },
      { status: 404 },
    );
  }

  const revisions = await store.listRevisions(slug);
  return NextResponse.json({ manual, revisions });
}

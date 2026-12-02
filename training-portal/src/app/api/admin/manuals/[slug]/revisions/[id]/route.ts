import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getCmsStore } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

export async function GET(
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
  const revision = await store.getRevision(slug, revisionId);
  if (!revision) {
    return NextResponse.json({ error: "Версия не найдена" }, { status: 404 });
  }

  return NextResponse.json({ revision });
}

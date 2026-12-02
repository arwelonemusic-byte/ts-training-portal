import { NextResponse } from "next/server";
import { getMergedCatalog } from "@/lib/cms/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const catalog = await getMergedCatalog({ includeDrafts: false });
    return NextResponse.json(catalog, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("Failed to load catalog:", err);
    return NextResponse.json(
      { error: "Не удалось загрузить каталог" },
      { status: 500 },
    );
  }
}

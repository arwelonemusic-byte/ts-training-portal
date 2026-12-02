import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { MAX_UPLOAD_BYTES, saveManualUpload } from "@/lib/cms/uploads";

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  try {
    const formData = await request.formData();
    const entry = formData.get("file");
    if (!entry || !(entry instanceof File)) {
      return NextResponse.json(
        { error: "Файл не передан (поле file)" },
        { status: 400 },
      );
    }

    if (entry.size === 0) {
      return NextResponse.json({ error: "Пустой файл" }, { status: 400 });
    }

    if (entry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Файл слишком большой (максимум 15 МБ)" },
        { status: 400 },
      );
    }

    const buffer = new Uint8Array(await entry.arrayBuffer());
    const saved = await saveManualUpload(entry.name || "image", buffer);

    return NextResponse.json({ url: saved.url }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNSUPPORTED_IMAGE_TYPE") {
      return NextResponse.json(
        { error: "Поддерживаются только PNG, JPG, WebP и GIF" },
        { status: 400 },
      );
    }
    console.error("Upload failed:", err);
    return NextResponse.json(
      { error: "Не удалось сохранить файл" },
      { status: 500 },
    );
  }
}

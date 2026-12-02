import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/*
 * Files uploaded through the Training Portal CMS live outside the app build
 * directory so deploys never wipe them: PORTAL_UPLOADS_DIR on Selectel
 * (/var/lib/ts-training-portal/uploads), or .data/uploads locally.
 */
// turbopackIgnore: runtime folder outside bundle
export const UPLOADS_DIR =
  process.env.PORTAL_UPLOADS_DIR ||
  path.join(/* turbopackIgnore: true */ process.cwd(), ".data", "uploads");

const URL_PREFIX = "/uploads/";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const UPLOAD_MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

export type SupportedExt = "png" | "jpg" | "webp" | "gif";

export function detectImageExt(bytes: Uint8Array): SupportedExt | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }

  // GIF: GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "gif";
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }

  return null;
}

function sanitizeBaseName(originalName: string): string {
  const withoutExt = originalName.replace(/\.[^.]+$/, "");
  const clean = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return clean || "image";
}

export async function saveManualUpload(
  originalName: string,
  bytes: Uint8Array,
): Promise<{ url: string; ext: SupportedExt }> {
  const ext = detectImageExt(bytes);
  if (!ext) {
    throw new Error("UNSUPPORTED_IMAGE_TYPE");
  }

  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 10);
  const base = sanitizeBaseName(originalName);
  const fileName = `${base}-${hash}.${ext}`;
  const targetDir = path.join(UPLOADS_DIR, "manuals");

  await mkdir(targetDir, { recursive: true });
  await writeFile(path.join(targetDir, fileName), bytes);

  return {
    url: `${URL_PREFIX}manuals/${fileName}`,
    ext,
  };
}

export function resolveUploadPath(urlOrParts: string | string[]): string | null {
  const parts =
    typeof urlOrParts === "string"
      ? urlOrParts.startsWith(URL_PREFIX)
        ? urlOrParts.slice(URL_PREFIX.length).split("/")
        : null
      : urlOrParts;

  if (
    !parts?.length ||
    parts.some((p) => !p || p === "." || p === ".." || /[\\:]/.test(p))
  ) {
    return null;
  }

  const root = path.resolve(UPLOADS_DIR);
  const resolved = path.resolve(root, ...parts);
  return resolved.startsWith(root + path.sep) ? resolved : null;
}

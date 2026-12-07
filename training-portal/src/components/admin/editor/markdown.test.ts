// Every seeded manual must survive markdown → visual editor → markdown with
// the page players see unchanged.
import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { manualRegistry } from "@/data/manuals";
import { parseManualMarkdown } from "@/lib/parseManual";
import { baseExtensions } from "./schema";
import { docToMarkdown, markdownToDoc } from "./markdown";

const extensions = baseExtensions();
const schema = getSchema(extensions);

function throughEditor(markdown: string): string {
  return docToMarkdown(markdownToDoc(markdown, schema));
}

/** Whitespace between and inside tags does not change what players see. */
function normalise(html: string): string {
  return html
    .replace(/\s+/g, " ")
    .replace(/>\s+</g, "><")
    .replace(/\s+</g, "<")
    .replace(/>\s+/g, ">")
    .trim();
}

describe("visual editor round trip", () => {
  for (const [slug, manual] of Object.entries(manualRegistry)) {
    const source = manual.markdown ?? "";

    it(`${slug}: renders the same after editing`, () => {
      const saved = throughEditor(source);
      expect(normalise(parseManualMarkdown(saved))).toBe(
        normalise(parseManualMarkdown(source)),
      );
    });

    it(`${slug}: saving twice changes nothing more`, () => {
      const once = throughEditor(source);
      expect(throughEditor(once)).toBe(once);
    });
  }

  it("keeps every custom block", () => {
    const source = [
      "## Раздел **жирный**",
      "",
      "> ⚠ Осторожно: *важно*",
      "",
      "> 🔴 Критично",
      "",
      "```example",
      "«Первый, я второй»",
      "«Принял»",
      "```",
      "",
      "```steps",
      "Шаг один",
      "Шаг два",
      "```",
      "",
      ':::formation[chevron.gif]{name="Клин"}',
      "Описание построения.",
      "",
      "+ Плюс",
      "- Минус",
      ":::",
      "",
      ":::youtube[abc123XYZ]",
      "",
      '<div class="image-row">',
      '<img src="/a.png" alt="A" />',
      '<img src="/b.png" alt="B &quot;q&quot;" />',
      "</div>",
      "",
      '<div class="marker-grid">',
      '<div class="marker-card"><img src="/m.png" alt="M" /><span>Метка</span></div>',
      "</div>",
      "",
      "| A | B |",
      "| --- | --- |",
      "| `x` | **y** \\| z |",
      "",
      "3. три",
      "4. четыре",
      "",
      "![Фото](/uploads/manuals/p.png)",
      "",
      "Текст и картинка ![Скобки](/uploads/a_\\(1\\).png) в одном абзаце,",
      "строка один\\",
      "строка два",
      "",
      "- пункт с **жирным**",
      "  - вложенный пункт",
      "- ещё пункт",
      "",
    ].join("\n");
    const saved = throughEditor(source);
    expect(normalise(parseManualMarkdown(saved))).toBe(normalise(parseManualMarkdown(source)));
  });
});

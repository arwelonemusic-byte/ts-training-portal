// Converts between manual markdown and the visual editor's document.
// Loading reuses the public renderer (markdown → HTML via parseManualMarkdown,
// then the parse rules in schema.ts), so the editor shows what players see.
// Saving writes the dialect src/lib/parseManual.ts reads.
import {
  defaultMarkdownSerializer,
  MarkdownSerializer,
  type MarkdownSerializerState,
} from "prosemirror-markdown";
import { DOMParser as PMDOMParser, type Node as PMNode, type Schema } from "@tiptap/pm/model";
import { parseManualMarkdown } from "@/lib/parseManual";
import type { CalloutVariant, FormationAttrs, MarkerAttrs, PictureAttrs } from "./schema";

type NodeSerializer = (
  state: MarkdownSerializerState,
  node: PMNode,
  parent: PMNode,
  index: number,
) => void;

const d = defaultMarkdownSerializer.nodes;

const CALLOUT_MARKER: Record<CalloutVariant, string> = {
  info: "",
  warning: "⚠ ",
  important: "🔴 ",
};

const attr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Writes `lines` verbatim as one block (no markdown escaping). */
function rawBlock(state: MarkdownSerializerState, node: PMNode, lines: string[]) {
  state.text(lines.join("\n"), false);
  state.closeBlock(node);
}

/** A fenced block whose lines are plain text: ```example / ```steps. */
function fencedLines(lang: string): NodeSerializer {
  return (state, node) => {
    const lines: string[] = [];
    node.forEach((line) => {
      if (line.textContent.trim()) lines.push(line.textContent);
    });
    rawBlock(state, node, ["```" + lang, ...lines, "```"]);
  };
}

/** Inline markdown of a table cell, on one line, with pipes escaped. */
function cellMarkdown(cell: PMNode): string {
  return serializer
    .serialize(cell)
    .trim()
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\|/g, "\\|");
}

const nodes: Record<string, NodeSerializer> = {
  paragraph: d.paragraph,
  text: d.text,
  heading: d.heading,
  horizontalRule: d.horizontal_rule,
  listItem: d.list_item,

  // Through state.text for the same reason as images (see below); a break
  // at the end of a paragraph is dropped.
  hardBreak(state, node, parent, index) {
    for (let i = index + 1; i < parent.childCount; i++) {
      if (parent.child(i).type !== node.type) {
        state.text("\\\n", false);
        return;
      }
    }
  },

  codeBlock(state, node) {
    const lang = (node.attrs.language as string | null) ?? "";
    rawBlock(state, node, ["```" + lang, ...node.textContent.split("\n"), "```"]);
  },

  // Written through state.text: prosemirror-markdown buffers a paragraph's
  // inline text, and its own image serializer (state.write) would put the
  // paragraph break into the output before the buffered text.
  image(state, node) {
    const alt = state.esc((node.attrs.alt as string | null) ?? "");
    const src = String(node.attrs.src ?? "").replace(/[()]/g, (c) => `\\${c}`);
    state.text(`![${alt}](${src})`, false);
  },

  bulletList(state, node) {
    state.renderList(node, "  ", () => "- ");
  },

  orderedList(state, node) {
    const start = Number(node.attrs.start ?? 1);
    const maxWidth = String(start + node.childCount - 1).length;
    const space = state.repeat(" ", maxWidth + 2);
    state.renderList(node, space, (i) => {
      const n = String(start + i);
      return state.repeat(" ", maxWidth - n.length) + n + ". ";
    });
  },

  callout(state, node) {
    const marker = CALLOUT_MARKER[node.attrs.variant as CalloutVariant] ?? "";
    state.wrapBlock("> ", "> " + marker, node, () => state.renderContent(node));
  },

  exampleBlock: fencedLines("example"),
  stepsBlock: fencedLines("steps"),

  formation(state, node) {
    const a = node.attrs as FormationAttrs;
    const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, " ").trim();
    // The renderer ends a formation at the first ":::" and reads the name up
    // to a double quote.
    const safe = (s: string) => oneLine(s).replace(/:::/g, ": : :");
    rawBlock(state, node, [
      `:::formation[${a.gif}]{name="${safe(a.name).replace(/"/g, "”")}"}`,
      safe(a.description),
      ...a.pros.filter((p) => p.trim()).map((p) => `+ ${safe(p)}`),
      ...a.cons.filter((c) => c.trim()).map((c) => `- ${safe(c)}`),
      ":::",
    ]);
  },

  youtube(state, node) {
    rawBlock(state, node, [`:::youtube[${node.attrs.videoId}]`]);
  },

  imageRow(state, node) {
    const images = node.attrs.images as PictureAttrs[];
    rawBlock(state, node, [
      '<div class="image-row">',
      ...images.map((i) => `<img src="${attr(i.src)}" alt="${attr(i.alt)}" />`),
      "</div>",
    ]);
  },

  markerGrid(state, node) {
    const markers = node.attrs.markers as MarkerAttrs[];
    rawBlock(state, node, [
      '<div class="marker-grid">',
      ...markers.map(
        (m) =>
          `<div class="marker-card"><img src="${attr(m.src)}" alt="${attr(m.alt)}" /><span>${attr(m.label)}</span></div>`,
      ),
      "</div>",
    ]);
  },

  table(state, node) {
    const rows: string[][] = [];
    node.forEach((row) => {
      const cells: string[] = [];
      row.forEach((cell) => cells.push(cellMarkdown(cell)));
      rows.push(cells);
    });
    if (rows.length === 0) return;
    const width = Math.max(...rows.map((r) => r.length));
    const line = (cells: string[]) =>
      "| " + Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ") + " |";
    rawBlock(state, node, [
      line(rows[0]),
      "|" + "---|".repeat(width),
      ...rows.slice(1).map(line),
    ]);
  },
};

// Table cells and rows are written by `table`; listed so that serialising a
// single cell (for its inline text) works.
nodes.tableCell = (state, node) => state.renderContent(node);
nodes.tableHeader = nodes.tableCell;

const marks = {
  bold: defaultMarkdownSerializer.marks.strong,
  italic: defaultMarkdownSerializer.marks.em,
  code: defaultMarkdownSerializer.marks.code,
  link: defaultMarkdownSerializer.marks.link,
};

const serializer = new MarkdownSerializer(nodes, marks, { hardBreakNodeName: "hardBreak" });

/** The editor's document as manual markdown. */
export function docToMarkdown(doc: PMNode): string {
  return serializer.serialize(doc, { tightLists: false }).trimEnd() + "\n";
}

/**
 * Manual markdown as an editor document. Uses ProseMirror's parser directly:
 * TipTap's own HTML loader drops whitespace-only text between inline tags,
 * which would glue «a» «b» together when they sit on separate lines.
 */
export function markdownToDoc(markdown: string, schema: Schema): PMNode {
  const html = parseManualMarkdown(markdown);
  const dom = new window.DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return PMDOMParser.fromSchema(schema).parse(dom.body);
}

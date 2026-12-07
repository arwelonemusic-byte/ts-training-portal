// The visual editor's document model. Each custom node reads the HTML that
// src/lib/parseManual.ts produces for one block of the manual dialect, so an
// article opens in the editor exactly as players see it. No React here: the
// round-trip test uses these nodes too, and the editor adds node views.
import { mergeAttributes, Node, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { BulletList, OrderedList } from "@tiptap/extension-list";

export type CalloutVariant = "info" | "warning" | "important";

export interface FormationAttrs {
  gif: string;
  name: string;
  description: string;
  pros: string[];
  cons: string[];
}

export interface PictureAttrs {
  src: string;
  alt: string;
}

export interface MarkerAttrs {
  src: string;
  alt: string;
  label: string;
}

const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";

/** Lists remember whether marked rendered them tight (no <p> in items). */
const tightAttribute = {
  tight: {
    default: true,
    parseHTML: (el: HTMLElement) => !el.querySelector(":scope > li > p"),
    renderHTML: () => ({}),
  },
};

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      variant: {
        default: "info" as CalloutVariant,
        parseHTML: (el) =>
          el.classList.contains("callout-warning")
            ? "warning"
            : el.classList.contains("callout-important")
              ? "important"
              : "info",
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    return [{ tag: "div.callout" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { class: `callout callout-${node.attrs.variant}` }),
      0,
    ];
  },
});

/** «Пример радиообмена»: one plain-text line per paragraph. */
export const ExampleBlock = Node.create({
  name: "exampleBlock",
  group: "block",
  content: "exampleLine+",
  defining: true,
  parseHTML() {
    return [{ tag: "div.example-block" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { class: "example-block" }), 0];
  },
});

export const ExampleLine = Node.create({
  name: "exampleLine",
  content: "text*",
  marks: "",
  defining: true,
  parseHTML() {
    return [{ tag: "p.example-line", priority: 60 }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["p", mergeAttributes(HTMLAttributes, { class: "example-line" }), 0];
  },
});

/** «Шаги»: numbered procedure, one plain-text step per item. */
export const StepsBlock = Node.create({
  name: "stepsBlock",
  group: "block",
  content: "stepsItem+",
  defining: true,
  parseHTML() {
    return [{ tag: "ol.procedure-block", priority: 60 }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["ol", mergeAttributes(HTMLAttributes, { class: "procedure-block" }), 0];
  },
});

export const StepsItem = Node.create({
  name: "stepsItem",
  content: "text*",
  marks: "",
  defining: true,
  parseHTML() {
    return [{ tag: "li", context: "stepsBlock/", priority: 60 }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["li", HTMLAttributes, 0];
  },
});

export const Formation = Node.create({
  name: "formation",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      gif: { default: "" },
      name: { default: "" },
      description: { default: "" },
      pros: { default: [] as string[] },
      cons: { default: [] as string[] },
    };
  },
  parseHTML() {
    return [
      {
        tag: "div.formation-card",
        getAttrs: (el) => {
          const items = (selector: string) =>
            [...el.querySelectorAll(`${selector} li`)].map((li) => {
              const copy = li.cloneNode(true) as Element;
              copy.querySelector(".formation-badge")?.remove();
              return text(copy);
            });
          const src = el.querySelector(".formation-img img")?.getAttribute("src") ?? "";
          return {
            gif: src.replace(/^\/animations\//, ""),
            name: text(el.querySelector(".formation-name")),
            description: text(el.querySelector(".formation-desc")),
            pros: items(".formation-pros"),
            cons: items(".formation-cons"),
          } satisfies FormationAttrs;
        },
      },
    ];
  },
  renderHTML({ node }) {
    const a = node.attrs as FormationAttrs;
    const list = (cls: string, badge: string, sign: string, entries: string[]) =>
      [
        "ul",
        { class: cls },
        ...entries.map((e) => [
          "li",
          {},
          ["span", { class: `formation-badge ${badge}` }, sign],
          e,
        ]),
      ] as const;
    return [
      "div",
      { class: "formation-card" },
      ["div", { class: "formation-img" }, ["img", { src: `/animations/${a.gif}`, alt: a.name }]],
      ["h4", { class: "formation-name" }, a.name],
      ["p", { class: "formation-desc" }, a.description],
      [
        "div",
        { class: "formation-grid" },
        ["div", {}, ["h5", { class: "formation-pros-title" }, "Плюсы"], list("formation-pros", "formation-pro", "+", a.pros)],
        ["div", {}, ["h5", { class: "formation-cons-title" }, "Минусы"], list("formation-cons", "formation-con", "−", a.cons)],
      ],
    ];
  },
});

export const YouTube = Node.create({
  name: "youtube",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { videoId: { default: "" } };
  },
  parseHTML() {
    return [
      {
        tag: "div.video-embed",
        getAttrs: (el) => {
          const src = el.querySelector("iframe")?.getAttribute("src") ?? "";
          return { videoId: src.split("/embed/")[1]?.split(/[?&#]/)[0] ?? "" };
        },
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      { class: "video-embed" },
      [
        "iframe",
        {
          src: `https://www.youtube.com/embed/${node.attrs.videoId}`,
          frameborder: "0",
          allowfullscreen: "true",
        },
      ],
    ];
  },
});

/** Two or three photos side by side. */
export const ImageRow = Node.create({
  name: "imageRow",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { images: { default: [] as PictureAttrs[] } };
  },
  parseHTML() {
    return [
      {
        tag: "div.image-row",
        getAttrs: (el) => ({
          images: [...el.querySelectorAll("img")].map((img) => ({
            src: img.getAttribute("src") ?? "",
            alt: img.getAttribute("alt") ?? "",
          })),
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      { class: "image-row" },
      ...(node.attrs.images as PictureAttrs[]).map((i) => ["img", { src: i.src, alt: i.alt }]),
    ];
  },
});

/** Grid of map-marker icons with captions. */
export const MarkerGrid = Node.create({
  name: "markerGrid",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { markers: { default: [] as MarkerAttrs[] } };
  },
  parseHTML() {
    return [
      {
        tag: "div.marker-grid",
        getAttrs: (el) => ({
          markers: [...el.querySelectorAll(".marker-card")].map((card) => {
            const img = card.querySelector("img");
            return {
              src: img?.getAttribute("src") ?? "",
              alt: img?.getAttribute("alt") ?? "",
              label: text(card.querySelector("span")),
            };
          }),
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "div",
      { class: "marker-grid" },
      ...(node.attrs.markers as MarkerAttrs[]).map((m) => [
        "div",
        { class: "marker-card" },
        ["img", { src: m.src, alt: m.alt }],
        ["span", {}, m.label],
      ]),
    ];
  },
});

/** Every extension except the React node views the editor adds on top. */
export function baseExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      blockquote: false,
      strike: false,
      underline: false,
      bulletList: false,
      orderedList: false,
      link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } },
    }),
    BulletList.extend({ addAttributes: () => ({ ...tightAttribute }) }),
    OrderedList.extend({
      addAttributes() {
        return { ...this.parent?.(), ...tightAttribute };
      },
    }),
    // Inline, as in markdown: a picture on its own line is a paragraph with
    // just an image in it.
    Image.configure({ inline: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Callout,
    ExampleBlock,
    ExampleLine,
    StepsBlock,
    StepsItem,
    Formation,
    YouTube,
    ImageRow,
    MarkerGrid,
  ];
}

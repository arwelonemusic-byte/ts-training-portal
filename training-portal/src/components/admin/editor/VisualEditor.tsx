"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  EditorContent,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Placeholder } from "@tiptap/extensions";
import type { JSONContent } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import {
  baseExtensions,
  Callout,
  Formation,
  ImageRow,
  MarkerGrid,
  YouTube,
  type CalloutVariant,
} from "./schema";
import { docToMarkdown, markdownToDoc } from "./markdown";
import {
  CalloutView,
  EditorAssetsContext,
  FormationView,
  ImageRowView,
  MarkerGridView,
  YouTubeView,
  type EditorAssets,
} from "./nodeViews";

export interface VisualEditorHandle {
  /** The current document as markdown, written out right away. */
  flush: () => string;
}

interface VisualEditorProps extends EditorAssets {
  markdown: string;
  onChange: (markdown: string) => void;
}

function buildExtensions() {
  const withView = new Map<string, Parameters<typeof ReactNodeViewRenderer>[0]>([
    [Callout.name, CalloutView],
    [Formation.name, FormationView],
    [YouTube.name, YouTubeView],
    [ImageRow.name, ImageRowView],
    [MarkerGrid.name, MarkerGridView],
  ]);
  return [
    ...baseExtensions().map((ext) => {
      const view = withView.get(ext.name);
      return view && "extend" in ext
        ? ext.extend({ addNodeView: () => ReactNodeViewRenderer(view) })
        : ext;
    }),
    Placeholder.configure({
      placeholder: ({ node }) =>
        node.type.name === "paragraph"
          ? "Пишите здесь. Нажмите «/», чтобы вставить блок: выноску, таблицу, фото…"
          : "",
    }),
  ];
}

// ── Insert menu ─────────────────────────────────────────────────────────

interface InsertItem {
  label: string;
  hint: string;
  run: (editor: Editor) => void;
}

const callout = (variant: CalloutVariant): JSONContent => ({
  type: "callout",
  attrs: { variant },
  content: [{ type: "paragraph" }],
});

/**
 * Puts a block after the paragraph the cursor is in (or in place of it, if
 * it is empty), never splitting text, and moves the cursor into the block.
 */
export function insertBlock(editor: Editor, content: JSONContent | JSONContent[]) {
  const { $from } = editor.state.selection;
  const top = $from.depth >= 1;
  const replaceEmpty =
    top && $from.depth === 1 && $from.parent.isTextblock && $from.parent.content.size === 0;
  const from = top ? (replaceEmpty ? $from.before(1) : $from.after(1)) : editor.state.selection.to;
  const range = replaceEmpty ? { from, to: $from.after(1) } : from;
  editor
    .chain()
    .focus()
    .insertContentAt(range, content)
    .command(({ tr }) => {
      tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(from + 1, tr.doc.content.size))));
      return true;
    })
    .scrollIntoView()
    .run();
}

const cell = (type: "tableHeader" | "tableCell"): JSONContent => ({
  type,
  content: [{ type: "paragraph" }],
});
const row = (type: "tableHeader" | "tableCell"): JSONContent => ({
  type: "tableRow",
  content: [cell(type), cell(type), cell(type)],
});

function insertItems(pickImage: () => void): InsertItem[] {
  const insert = (content: JSONContent) => (editor: Editor) => insertBlock(editor, content);
  return [
    { label: "Инфо", hint: "Серая выноска с пояснением", run: insert(callout("info")) },
    { label: "Внимание", hint: "Жёлтая выноска-предупреждение", run: insert(callout("warning")) },
    { label: "Важно", hint: "Красная выноска: критично", run: insert(callout("important")) },
    {
      label: "Пример радиообмена",
      hint: "Реплики моноширинным шрифтом, каждая с новой строки",
      run: insert({ type: "exampleBlock", content: [{ type: "exampleLine" }] }),
    },
    {
      label: "Шаги",
      hint: "Нумерованная процедура в кружках",
      run: insert({ type: "stepsBlock", content: [{ type: "stepsItem" }] }),
    },
    {
      label: "Таблица",
      hint: "3 × 3, первая строка — заголовок",
      run: insert({
        type: "table",
        content: [row("tableHeader"), row("tableCell"), row("tableCell")],
      }),
    },
    { label: "Изображение", hint: "Загрузить картинку или GIF", run: () => pickImage() },
    {
      label: "Ряд фото",
      hint: "2–3 фото рядом",
      run: insert({ type: "imageRow", attrs: { images: [] } }),
    },
    {
      label: "Построение",
      hint: "Карточка с анимацией, плюсами и минусами",
      run: insert({
        type: "formation",
        attrs: { gif: "", name: "", description: "", pros: [""], cons: [""] },
      }),
    },
    {
      label: "Видео YouTube",
      hint: "Встроенный плеер",
      run: insert({ type: "youtube", attrs: { videoId: "" } }),
    },
    {
      label: "Разделитель",
      hint: "Горизонтальная линия",
      run: insert({ type: "horizontalRule" }),
    },
  ];
}

function ToolButton({
  label,
  title,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={title ?? label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md px-2 text-sm transition-colors disabled:cursor-default disabled:opacity-30 ${
        active
          ? "bg-bg-card-hover text-text-primary"
          : "text-text-secondary hover:bg-bg-card-hover hover:text-text-primary"
      }`}
    >
      {children ?? label}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px bg-border-military" aria-hidden="true" />;

/** Asks for a link address next to the button instead of a browser prompt. */
function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [href, setHref] = useState((editor.getAttributes("link").href as string) ?? "");
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        const url = href.trim();
        const chain = editor.chain().focus().extendMarkRange("link");
        if (url) chain.setLink({ href: url }).run();
        else chain.unsetLink().run();
        onDone();
      }}
    >
      <input
        autoFocus
        value={href}
        onChange={(e) => setHref(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone();
        }}
        placeholder="https://… или /manual/…"
        className="h-8 w-60 rounded-md border border-border-military bg-bg-primary px-2 text-sm text-text-primary outline-none focus:border-accent-red"
      />
      <button type="submit" className="h-8 cursor-pointer rounded-md bg-bg-card-hover px-2 text-xs font-semibold text-text-primary">
        OK
      </button>
    </form>
  );
}

const VisualEditor = forwardRef<VisualEditorHandle, VisualEditorProps>(function VisualEditor(
  { markdown, onChange, animations, upload },
  ref,
) {
  const extensions = useMemo(() => buildExtensions(), []);
  const lastMarkdown = useRef(markdown);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  const [insertOpen, setInsertOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState<"toolbar" | "bubble" | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const uploadRef = useRef(upload);
  uploadRef.current = upload;

  function emit(editor: Editor): string {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    const md = docToMarkdown(editor.state.doc);
    lastMarkdown.current = md;
    onChangeRef.current(md);
    return md;
  }

  /** Uploads images and puts each on its own line at `pos` (or the cursor). */
  async function insertImages(editor: Editor, files: File[], pos?: number) {
    for (const file of files) {
      const url = await uploadRef.current(file);
      if (!url) continue;
      const content = {
        type: "paragraph",
        content: [{ type: "image", attrs: { src: url, alt: file.name.replace(/\.[^.]+$/, "") } }],
      };
      if (pos !== undefined) editor.chain().focus().insertContentAt(pos, content).run();
      else insertBlock(editor, content);
    }
  }

  const editor = useEditor({
    extensions,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "manual-markdown visual-editor",
        "aria-label": "Текст статьи",
      },
      handleKeyDown(view, event) {
        // «/» on an empty line opens the insert menu.
        const { $from, empty } = view.state.selection;
        if (
          event.key === "/" &&
          empty &&
          $from.parent.type.name === "paragraph" &&
          $from.parent.content.size === 0
        ) {
          setInsertOpen(true);
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
        if (files.length === 0 || !editorRef.current) return false;
        event.preventDefault();
        void insertImages(editorRef.current, files);
        return true;
      },
      handleDrop(view, event, _slice, moved) {
        if (moved) return false;
        const files = [...(event.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith("image/"));
        if (files.length === 0 || !editorRef.current) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImages(editorRef.current, files, pos);
        return true;
      },
    },
    onCreate({ editor }) {
      editor.commands.setContent(markdownToDoc(markdown, editor.schema).toJSON(), {
        emitUpdate: false,
      });
    },
    onUpdate({ editor }) {
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => emit(editor), 250);
    },
  });
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;

  // Text replaced from outside (version history, .md upload, discard): reload.
  useEffect(() => {
    if (!editor || markdown === lastMarkdown.current) return;
    lastMarkdown.current = markdown;
    editor.commands.setContent(markdownToDoc(markdown, editor.schema).toJSON(), {
      emitUpdate: false,
    });
  }, [editor, markdown]);

  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
    },
    [],
  );

  useImperativeHandle(ref, () => ({
    flush: () => (editor ? emit(editor) : lastMarkdown.current),
  }));

  useEffect(() => {
    if (!insertOpen) return;
    insertMenuRef.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    function onDown(e: MouseEvent) {
      if (insertMenuRef.current && !insertMenuRef.current.contains(e.target as Node)) {
        setInsertOpen(false);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [insertOpen]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            block: e.isActive("heading", { level: 1 })
              ? "h1"
              : e.isActive("heading", { level: 2 })
                ? "h2"
                : e.isActive("heading", { level: 3 })
                  ? "h3"
                  : "p",
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            link: e.isActive("link"),
            bulletList: e.isActive("bulletList"),
            orderedList: e.isActive("orderedList"),
            inTable: e.isActive("table"),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  const items = useMemo(() => insertItems(() => imageInput.current?.click()), []);

  if (!editor || !state) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center rounded-2xl border border-border-military bg-bg-primary text-sm text-text-muted">
        Загрузка редактора…
      </div>
    );
  }

  function setBlock(value: string) {
    const chain = editor!.chain().focus();
    if (value === "p") chain.setParagraph().run();
    else chain.setHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run();
  }

  return (
    <EditorAssetsContext.Provider value={{ animations, upload }}>
      <div className="rounded-2xl border border-border-military bg-bg-primary">
        {/* Toolbar */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-0.5 rounded-t-2xl border-b border-border-military bg-bg-card px-2 py-1.5">
          <select
            value={state.block}
            onChange={(e) => setBlock(e.target.value)}
            aria-label="Тип текста"
            className="h-8 cursor-pointer rounded-md border border-border-military bg-bg-primary px-2 text-sm text-text-primary outline-none"
          >
            <option value="p">Обычный текст</option>
            <option value="h2">Заголовок раздела</option>
            <option value="h3">Подзаголовок</option>
            {state.block === "h1" && <option value="h1">Заголовок страницы</option>}
          </select>
          <Divider />
          <ToolButton label="Жирный" title="Жирный (Ctrl+B)" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
            <b>Ж</b>
          </ToolButton>
          <ToolButton label="Курсив" title="Курсив (Ctrl+I) — на портале выделяется красным" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <i>К</i>
          </ToolButton>
          {linkOpen === "toolbar" ? (
            <LinkField editor={editor} onDone={() => setLinkOpen(null)} />
          ) : (
            <ToolButton label="Ссылка" active={state.link} onClick={() => setLinkOpen("toolbar")}>
              🔗
            </ToolButton>
          )}
          <Divider />
          <ToolButton label="Маркированный список" active={state.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()}>
            • —
          </ToolButton>
          <ToolButton label="Нумерованный список" active={state.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
            1.
          </ToolButton>
          <Divider />
          <div className="relative" ref={insertMenuRef}>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setInsertOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={insertOpen}
              className="flex h-8 cursor-pointer items-center gap-1 rounded-md bg-accent-red/15 px-3 text-sm font-semibold text-accent-red hover:bg-accent-red/25"
            >
              + Вставить
            </button>
            {insertOpen && (
              <div
                role="menu"
                aria-label="Вставить блок"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setInsertOpen(false);
                    editor.commands.focus();
                  }
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const buttons = [...(insertMenuRef.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [])];
                    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
                    const next = e.key === "ArrowDown" ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
                    buttons[next]?.focus();
                  }
                }}
                className="absolute left-0 top-full z-30 mt-1 max-h-[70vh] w-72 overflow-y-auto rounded-xl border border-border-military bg-bg-card p-1.5 shadow-2xl"
              >
                {items.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setInsertOpen(false);
                      // After the menu is gone, so focus goes back to the text.
                      requestAnimationFrame(() => item.run(editor));
                    }}
                    className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left hover:bg-bg-card-hover focus:bg-bg-card-hover focus:outline-none"
                  >
                    <span className="block text-sm font-medium text-text-primary">{item.label}</span>
                    <span className="block text-[11px] text-text-muted">{item.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {state.inTable && (
            <>
              <Divider />
              <span className="px-1 text-xs text-text-muted">Таблица:</span>
              <ToolButton label="+ строка" onClick={() => editor.chain().focus().addRowAfter().run()} />
              <ToolButton label="+ столбец" onClick={() => editor.chain().focus().addColumnAfter().run()} />
              <ToolButton label="− строка" onClick={() => editor.chain().focus().deleteRow().run()} />
              <ToolButton label="− столбец" onClick={() => editor.chain().focus().deleteColumn().run()} />
              <ToolButton label="Удалить таблицу" onClick={() => editor.chain().focus().deleteTable().run()} />
            </>
          )}
          <div className="ml-auto flex">
            <ToolButton label="Отменить" title="Отменить (Ctrl+Z)" disabled={!state.canUndo} onClick={() => editor.chain().focus().undo().run()}>
              ↶
            </ToolButton>
            <ToolButton label="Повторить" title="Повторить (Ctrl+Shift+Z)" disabled={!state.canRedo} onClick={() => editor.chain().focus().redo().run()}>
              ↷
            </ToolButton>
          </div>
          <input
            ref={imageInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              void insertImages(editor, files);
            }}
          />
        </div>

        <BubbleMenu
          editor={editor}
          shouldShow={({ editor: e, state: s }) =>
            !s.selection.empty && e.isEditable && s.selection instanceof TextSelection
          }
          className="flex items-center gap-0.5 rounded-lg border border-border-military bg-bg-card p-1 shadow-xl"
        >
          {linkOpen === "bubble" ? (
            <LinkField editor={editor} onDone={() => setLinkOpen(null)} />
          ) : (
            <>
              <ToolButton label="Жирный" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
                <b>Ж</b>
              </ToolButton>
              <ToolButton label="Курсив" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
                <i>К</i>
              </ToolButton>
              <ToolButton label="Ссылка" active={state.link} onClick={() => setLinkOpen("bubble")}>
                🔗
              </ToolButton>
              {state.link && (
                <ToolButton label="Убрать ссылку" onClick={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}>
                  ✕🔗
                </ToolButton>
              )}
            </>
          )}
        </BubbleMenu>

        <div className="px-6 py-6 sm:px-10">
          <EditorContent editor={editor} />
        </div>
      </div>
    </EditorAssetsContext.Provider>
  );
});

export default VisualEditor;

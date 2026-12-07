"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseManualMarkdown } from "@/lib/parseManual";
import MarkdownManual from "@/components/MarkdownManual";
import type {
  CmsCustomTier,
  CmsManual,
  CmsManualDraft,
  CmsManualRevision,
  CmsManualRevisionSummary,
  ManualPlacement,
  ManualStatus,
} from "@/lib/cms/types";
import type { CoreTierMeta } from "@/lib/cms/store";
import { AVAILABLE_DISCORD_ROLES, transliterateToSlug } from "@/lib/cms/slug";

interface ManualEditorProps {
  mode: "create" | "edit";
  initialManual?: CmsManual;
  initialRevisions?: CmsManualRevisionSummary[];
  initialCustomTiers: CmsCustomTier[];
  coreTiers: CoreTierMeta[];
  animations: string[];
  defaultTierId?: string | null;
  defaultPlacement?: ManualPlacement;
}

type LayoutMode = "split" | "editor" | "preview";
type PlacementChoice = "existing_tier" | "new_extra_tier" | "unlisted";
type SaveAction = "save" | "publish" | "unpublish" | "discard";

const DEFAULT_MARKDOWN = "## Введение\n\nНачните писать материал здесь.\n";

/** The fields whose change means there is something to save. */
function snapshotOf(content: {
  title: string;
  markdown: string;
  placementChoice: PlacementChoice;
  tierId: string;
  sortOrder: number;
}): string {
  return JSON.stringify(content);
}

function formatMskDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      timeZone: "Europe/Moscow",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function ManualEditor({
  mode,
  initialManual,
  initialRevisions = [],
  initialCustomTiers,
  coreTiers,
  animations,
  defaultTierId,
  defaultPlacement,
}: ManualEditorProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);

  // A published article with pending changes opens on those changes.
  const initialContent = initialManual?.draft ?? initialManual;
  const fallbackTierId = defaultTierId ?? coreTiers[0]?.id ?? "basic";

  const [title, setTitle] = useState(initialContent?.title ?? "");
  const [slug, setSlug] = useState(initialManual?.slug ?? "");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(mode === "edit");
  const [markdown, setMarkdown] = useState(
    initialContent?.markdown ?? DEFAULT_MARKDOWN,
  );
  const [placementChoice, setPlacementChoice] = useState<PlacementChoice>(() => {
    if (initialContent) {
      return initialContent.placement === "unlisted" ? "unlisted" : "existing_tier";
    }
    return defaultPlacement === "unlisted" ? "unlisted" : "existing_tier";
  });
  const [tierId, setTierId] = useState<string>(
    initialContent?.tierId ?? fallbackTierId,
  );
  const [sortOrder, setSortOrder] = useState<number>(
    initialContent?.sortOrder ?? 100,
  );
  const customTiers = initialCustomTiers;

  // What the server holds: whether players see the article, whether it has
  // unpublished changes, and the version our next save must be based on.
  const [liveStatus, setLiveStatus] = useState<ManualStatus>(
    initialManual?.status ?? "draft",
  );
  const [pendingDraft, setPendingDraft] = useState<CmsManualDraft | null>(
    initialManual?.draft ?? null,
  );
  const [version, setVersion] = useState(initialManual?.version ?? 0);
  const [lastSaved, setLastSaved] = useState<{ at: string; by: string | null } | null>(
    initialManual
      ? { at: initialManual.updatedAt, by: initialManual.updatedBy }
      : null,
  );
  const [conflict, setConflict] = useState<{
    updatedAt: string;
    updatedBy: string | null;
    action: SaveAction;
  } | null>(null);

  // Inline new "Допы" card fields (create mode)
  const [newTierTitle, setNewTierTitle] = useState("");
  const [newTierDescription, setNewTierDescription] = useState("");
  const [newTierRoles, setNewTierRoles] = useState<string[]>([]);

  // Editor state
  const [layout, setLayout] = useState<LayoutMode>("split");
  const [metaOpen, setMetaOpen] = useState(mode === "create");
  const [formationMenuOpen, setFormationMenuOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState<SaveAction | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );

  // Saved baseline for dirty check
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    snapshotOf({
      title: initialContent?.title ?? "",
      markdown: initialContent?.markdown ?? DEFAULT_MARKDOWN,
      placementChoice:
        (initialContent?.placement ?? defaultPlacement) === "unlisted"
          ? "unlisted"
          : "existing_tier",
      tierId: initialContent?.tierId ?? fallbackTierId,
      sortOrder: initialContent?.sortOrder ?? 100,
    }),
  );

  const isDirty = useMemo(() => {
    if (mode === "create" && placementChoice === "new_extra_tier" && newTierTitle) {
      return true;
    }
    return (
      snapshotOf({ title, markdown, placementChoice, tierId, sortOrder }) !==
      savedSnapshot
    );
  }, [
    mode,
    placementChoice,
    newTierTitle,
    title,
    markdown,
    tierId,
    sortOrder,
    savedSnapshot,
  ]);

  const isPublished = mode === "edit" && liveStatus === "published";
  const canPublish = mode === "create" || !isPublished || isDirty || Boolean(pendingDraft);

  // Close the "more" menu on an outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // Revision drawer state
  const [revisions, setRevisions] =
    useState<CmsManualRevisionSummary[]>(initialRevisions);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedRevision, setSelectedRevision] =
    useState<CmsManualRevision | null>(null);
  const [loadingRevision, setLoadingRevision] = useState(false);

  // Live preview
  const deferredMarkdown = useDeferredValue(markdown);
  const previewHtml = useMemo(
    () => parseManualMarkdown(deferredMarkdown),
    [deferredMarkdown],
  );
  const headingCount = useMemo(
    () => (previewHtml.match(/<h2[^>]*>/gi) ?? []).length,
    [previewHtml],
  );

  function showToast(kind: "ok" | "err", text: string) {
    setToast({ kind, text });
  }

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  // Warn on tab close when dirty
  const allowLeaveRef = useRef(false);
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty && !allowLeaveRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  function handleTitleChange(val: string) {
    setTitle(val);
    if (mode === "create" && !slugManuallyEdited) {
      setSlug(transliterateToSlug(val));
    }
  }

  function insertAtCursor(
    before: string,
    after = "",
    placeholder = "",
  ) {
    const el = textareaRef.current;
    if (!el) {
      setMarkdown((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = markdown.slice(start, end) || placeholder;
    const next =
      markdown.slice(0, start) + before + selected + after + markdown.slice(end);
    setMarkdown(next);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  }

  function replacePlaceholder(token: string, replacement: string) {
    setMarkdown((prev) => prev.replace(token, replacement));
  }

  async function uploadImageFile(file: File) {
    const placeholder = `![Загрузка ${file.name}...]()`;
    insertAtCursor(`\n${placeholder}\n`);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/admin/uploads", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        replacePlaceholder(placeholder, "");
        showToast("err", data.error ?? "Ошибка загрузки изображения");
        return;
      }
      const alt = file.name.replace(/\.[^.]+$/, "") || "Изображение";
      replacePlaceholder(placeholder, `![${alt}](${data.url})`);
      showToast("ok", "Изображение загружено");
    } catch {
      replacePlaceholder(placeholder, "");
      showToast("err", "Ошибка сети при загрузке");
    } finally {
      setUploading(false);
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void uploadImageFile(file);
          return;
        }
      }
    }
  }

  function handleDrop(e: React.DragEvent<HTMLTextAreaElement>) {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (files[0]) {
      void uploadImageFile(files[0]);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab") {
      e.preventDefault();
      insertAtCursor("  ");
    }
  }

  // Take in what the server now holds after a successful write. The editor
  // text is left alone: it is what was just saved.
  function applyServerManual(manual: CmsManual) {
    const content = manual.draft ?? manual;
    setLiveStatus(manual.status);
    setPendingDraft(manual.draft);
    setVersion(manual.version);
    setLastSaved({ at: manual.updatedAt, by: manual.updatedBy });
    setSavedSnapshot(
      snapshotOf({
        title: content.title,
        markdown: content.markdown,
        placementChoice: content.placement === "unlisted" ? "unlisted" : "existing_tier",
        tierId: content.tierId ?? tierId,
        sortOrder: content.sortOrder,
      }),
    );
  }

  const handleSave = useCallback(
    async (action: SaveAction, options?: { force?: boolean }) => {
      if (saving) return;
      if (action !== "discard") {
        if (!title.trim()) {
          showToast("err", "Укажите заголовок статьи");
          setMetaOpen(true);
          return;
        }
        if (mode === "create" && !slug.trim()) {
          showToast("err", "Укажите адрес страницы");
          setMetaOpen(true);
          return;
        }
        if (
          mode === "create" &&
          placementChoice === "new_extra_tier" &&
          !newTierTitle.trim()
        ) {
          showToast("err", "Укажите название новой карточки «Допы»");
          setMetaOpen(true);
          return;
        }
      }

      setSaving(action);
      try {
        const placement: ManualPlacement =
          placementChoice === "unlisted" ? "unlisted" : "tier";

        if (mode === "create") {
          const res = await fetch("/api/admin/manuals", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slug: slug.trim().toLowerCase(),
              title: title.trim(),
              markdown,
              status: action === "publish" ? "published" : "draft",
              placement,
              tierId: placement === "tier" ? tierId : null,
              sortOrder,
              ...(placementChoice === "new_extra_tier"
                ? {
                    newTier: {
                      title: newTierTitle.trim(),
                      description: newTierDescription.trim(),
                      requiredRoles: newTierRoles,
                    },
                  }
                : {}),
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            showToast("err", data.error ?? "Не удалось создать статью");
            return;
          }
          router.push(`/admin/manuals/${data.manual.slug}`);
          router.refresh();
          return;
        }

        const res = await fetch(
          `/api/admin/manuals/${encodeURIComponent(initialManual!.slug)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action,
              baseVersion: version,
              force: options?.force ?? false,
              title: title.trim(),
              markdown,
              placement,
              tierId: placement === "tier" ? tierId : null,
              sortOrder,
            }),
          },
        );
        const data = await res.json();
        if (res.status === 409 && data.conflict) {
          setConflict({ ...data.conflict, action });
          return;
        }
        if (!res.ok) {
          showToast("err", data.error ?? "Не удалось сохранить статью");
          return;
        }

        const manual = data.manual as CmsManual;
        if (action === "discard") {
          // Back to the live article.
          setTitle(manual.title);
          setMarkdown(manual.markdown);
          setPlacementChoice(manual.placement === "unlisted" ? "unlisted" : "existing_tier");
          if (manual.tierId) setTierId(manual.tierId);
          setSortOrder(manual.sortOrder);
        }
        applyServerManual(manual);
        setRevisions(data.revisions ?? []);
        setConflict(null);

        if (action === "publish") {
          showToast("ok", "Опубликовано — игроки видят эту версию");
        } else if (action === "unpublish") {
          showToast("ok", "Снято с публикации — игроки больше не видят статью");
        } else if (action === "discard") {
          showToast("ok", "Изменения отменены — открыта опубликованная версия");
        } else if (manual.status === "published") {
          showToast("ok", "Черновик сохранён. Игроки видят прежнюю версию");
        } else {
          showToast("ok", "Черновик сохранён");
        }
        router.refresh();
      } catch {
        showToast("err", "Ошибка сети при сохранении");
      } finally {
        setSaving(null);
      }
    },
    [
      saving,
      title,
      mode,
      slug,
      placementChoice,
      newTierTitle,
      newTierDescription,
      newTierRoles,
      markdown,
      tierId,
      sortOrder,
      version,
      initialManual,
      router,
    ],
  );

  // Ctrl+S / Cmd+S saves a draft.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (mode === "create" || isDirty) {
          void handleSave("save");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, mode, isDirty]);

  function handlePublish() {
    void handleSave("publish");
  }

  function handleUnpublish() {
    setMenuOpen(false);
    if (
      !confirm(
        "Снять статью с публикации? Игроки перестанут её видеть, пока вы не опубликуете её снова. Текущий текст из редактора будет сохранён.",
      )
    ) {
      return;
    }
    void handleSave("unpublish");
  }

  function handleDiscardDraft() {
    setMenuOpen(false);
    if (
      !confirm(
        "Отменить все неопубликованные изменения? Редактор вернётся к версии, которую сейчас видят игроки. Отменённый текст останется в истории версий.",
      )
    ) {
      return;
    }
    void handleSave("discard");
  }

  function handleLoadTheirVersion() {
    if (
      !confirm(
        "Загрузить сохранённую версию? Ваши несохранённые правки пропадут. Если они нужны, сначала скачайте их как .md.",
      )
    ) {
      return;
    }
    // Skip the "unsaved changes" prompt: the user just agreed to drop them.
    allowLeaveRef.current = true;
    window.location.reload();
  }

  async function handleDelete() {
    setMenuOpen(false);
    if (!initialManual || initialManual.isCore) return;
    if (
      !confirm(
        `Удалить статью «${initialManual.title}»? Её нельзя будет восстановить, вместе с ней удалится история версий.`,
      )
    ) {
      return;
    }
    const res = await fetch(
      `/api/admin/manuals/${encodeURIComponent(initialManual.slug)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      router.push("/admin");
      router.refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      showToast("err", data.error ?? "Не удалось удалить статью");
    }
  }

  function handleDownloadMd() {
    setMenuOpen(false);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug || "manual"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportMd(file: File) {
    const text = await file.text();
    if (
      markdown.trim() &&
      markdown !== DEFAULT_MARKDOWN &&
      !confirm(
        `Заменить весь текст статьи содержимым файла ${file.name}? Изменение не сохранится, пока вы не нажмёте «Сохранить черновик».`,
      )
    ) {
      return;
    }
    setMarkdown(text);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.md$/i, ""));
    }
    showToast("ok", `Загружен файл ${file.name}`);
  }

  async function openRevision(revId: number) {
    if (!initialManual) return;
    setLoadingRevision(true);
    try {
      const res = await fetch(
        `/api/admin/manuals/${encodeURIComponent(initialManual.slug)}/revisions/${revId}`,
      );
      const data = await res.json();
      if (res.ok && data.revision) {
        setSelectedRevision(data.revision);
      }
    } finally {
      setLoadingRevision(false);
    }
  }

  // Put an old version into the editor. Nothing is saved until the user
  // saves or publishes, so this never changes what players see by itself.
  function loadRevisionIntoEditor(rev: CmsManualRevision) {
    if (
      isDirty &&
      !confirm("Заменить текст в редакторе этой версией? Несохранённые правки пропадут.")
    ) {
      return;
    }
    setTitle(rev.title);
    setMarkdown(rev.markdown);
    setSelectedRevision(null);
    setHistoryOpen(false);
    showToast("ok", "Версия загружена в редактор — сохраните или опубликуйте её");
  }

  function insertFormation(gif: string) {
    const label = gif.replace(/\.gif$/i, "");
    insertAtCursor(
      `\n:::formation[${gif}]{name="Название (${label})"}\nКраткое описание построения.\n\n+ Преимущество\n- Недостаток\n:::\n`,
    );
    setFormationMenuOpen(false);
  }

  function insertYoutube() {
    const id = prompt("Введите ID или ссылку на видео YouTube:");
    if (!id) return;
    const match = id.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    const videoId = (match ? match[1] : id).trim();
    if (videoId) {
      insertAtCursor(`\n:::youtube[${videoId}]\n`);
    }
  }

  const basicsTiers = coreTiers.filter((t) => t.group === "basics");
  const coreExtrasTiers = coreTiers.filter((t) => t.group === "extras");

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
      {/* Top action bar */}
      <div className="mb-4 rounded-2xl border border-border-military bg-bg-card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Link
              href="/admin"
              className="rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary"
            >
              ← К списку
            </Link>
            <h1
              className="text-lg font-bold text-text-primary"
              style={{ fontFamily: "var(--font-roboto-slab), serif" }}
            >
              {mode === "create" ? "Новая статья" : title || initialManual?.title}
            </h1>
            {mode === "edit" && liveStatus === "draft" && (
              <span className="rounded-full bg-accent-amber/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent-amber">
                Черновик
              </span>
            )}
            {isPublished && (
              <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#76e176]">
                Опубликовано
              </span>
            )}
            {isPublished && pendingDraft && (
              <span className="rounded-full border border-accent-amber/50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-amber">
                Есть неопубликованные изменения
              </span>
            )}
            {isDirty && (
              <span className="rounded-full border border-border-military px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                ● Не сохранено
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Layout mode */}
            <div className="flex overflow-hidden rounded-lg border border-border-military bg-bg-primary text-xs font-medium">
              {(
                [
                  ["split", "Сплит"],
                  ["editor", "Редактор"],
                  ["preview", "Превью"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setLayout(val)}
                  className={`cursor-pointer px-2.5 py-1.5 transition-colors ${
                    layout === val
                      ? "bg-bg-card-hover text-text-primary"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setMetaOpen((o) => !o)}
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
            >
              {metaOpen ? "Скрыть настройки" : "Настройки"}
            </button>

            {/* Everything that is not saving or publishing */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
              >
                Ещё ▾
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-40 mt-1 w-72 rounded-xl border border-border-military bg-bg-card p-1.5 shadow-xl"
                >
                  {mode === "edit" && initialManual && (
                    <MenuLink
                      href={`/manual/${initialManual.slug}`}
                      label="Открыть на портале"
                      hint={
                        pendingDraft
                          ? "Покажет опубликованную версию, без черновика"
                          : undefined
                      }
                    />
                  )}
                  {mode === "edit" && (
                    <MenuItem
                      label={`История версий (${revisions.length})`}
                      onClick={() => {
                        setMenuOpen(false);
                        setHistoryOpen(true);
                      }}
                    />
                  )}
                  <MenuItem label="Скачать .md" onClick={handleDownloadMd} />
                  <MenuItem
                    label="Загрузить .md"
                    hint="Заменит текст в редакторе"
                    onClick={() => {
                      setMenuOpen(false);
                      mdInputRef.current?.click();
                    }}
                  />

                  {mode === "edit" && (pendingDraft || isPublished || !initialManual?.isCore) && (
                    <div className="my-1 h-px bg-border-subtle" />
                  )}
                  {isPublished && pendingDraft && (
                    <MenuItem
                      label="Отменить неопубликованные изменения"
                      hint="Вернуться к версии, которую видят игроки"
                      onClick={handleDiscardDraft}
                    />
                  )}
                  {isPublished && (
                    <MenuItem
                      label="Снять с публикации"
                      hint="Игроки перестанут видеть статью"
                      onClick={handleUnpublish}
                    />
                  )}
                  {mode === "edit" && initialManual && !initialManual.isCore && (
                    <MenuItem label="Удалить статью" danger onClick={() => void handleDelete()} />
                  )}
                </div>
              )}
            </div>
            <input
              ref={mdInputRef}
              type="file"
              accept=".md,.txt,text/markdown,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportMd(f);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => void handleSave("save")}
              disabled={saving !== null || (mode === "edit" && !isDirty)}
              title="Ctrl+S"
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3.5 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:bg-bg-card-hover disabled:cursor-default disabled:opacity-40"
            >
              {saving === "save" ? "Сохранение..." : "Сохранить черновик"}
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={saving !== null || !canPublish}
              title={canPublish ? undefined : "Нет изменений для публикации"}
              className="cursor-pointer rounded-lg bg-accent-red px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-accent-red-dark disabled:cursor-default disabled:opacity-40"
            >
              {saving === "publish"
                ? "Публикация..."
                : isPublished
                  ? "Опубликовать изменения"
                  : "Опубликовать"}
            </button>
          </div>
        </div>

        {/* What the buttons will do, in words */}
        <p className="mt-2 text-xs text-text-muted">
          {mode === "create" &&
            "Новая статья не видна игрокам, пока вы её не опубликуете. «Сохранить черновик» сохраняет её только для редакторов."}
          {mode === "edit" &&
            liveStatus === "draft" &&
            "Черновик: статья не видна игрокам. «Опубликовать» откроет её на портале."}
          {isPublished &&
            !pendingDraft &&
            "Игроки видят эту версию. Правки сохраняются черновиком и появятся на портале только после «Опубликовать изменения»."}
          {isPublished && pendingDraft && (
            <>
              Игроки видят прежнюю версию. Ваши сохранённые правки появятся на портале после
              «Опубликовать изменения».{" "}
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="cursor-pointer text-text-secondary underline hover:text-text-primary"
              >
                Отменить изменения
              </button>
            </>
          )}
          {lastSaved && (
            <span className="ml-1">
              · Последнее сохранение: {formatMskDate(lastSaved.at)}
              {lastSaved.by ? `, ${lastSaved.by}` : ""}
            </span>
          )}
        </p>
      </div>

      {conflict && (
        <div
          role="alert"
          className="mb-4 rounded-2xl border border-failure/50 bg-failure/10 p-4"
        >
          <p className="text-sm font-semibold text-[#f08b80]">
            Статью изменили, пока вы её редактировали
          </p>
          <p className="mt-1 text-sm text-text-secondary">
            Последнее сохранение: {formatMskDate(conflict.updatedAt)}
            {conflict.updatedBy ? `, ${conflict.updatedBy}` : ""}. Ваши правки ещё
            не сохранены. Если сохранить их поверх, чужие изменения пропадут (они
            останутся в истории версий).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadMd}
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover"
            >
              Скачать мою версию .md
            </button>
            <button
              type="button"
              onClick={handleLoadTheirVersion}
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover"
            >
              Открыть сохранённую версию
            </button>
            <button
              type="button"
              onClick={() => void handleSave(conflict.action, { force: true })}
              disabled={saving !== null}
              className="cursor-pointer rounded-lg border border-failure/50 px-3 py-1.5 text-xs font-semibold text-[#f08b80] hover:bg-failure/15 disabled:opacity-50"
            >
              Сохранить мою поверх
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-xl ${
            toast.kind === "ok"
              ? "border border-success/40 bg-bg-card text-[#76e176]"
              : "border border-failure/50 bg-bg-card text-[#f08b80]"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Collapsible metadata panel */}
      {metaOpen && (
        <div className="mb-4 rounded-2xl border border-border-military bg-bg-card p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Заголовок статьи
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="Например: Работа с беспилотником"
                className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                URL Slug
              </label>
              <input
                type="text"
                value={slug}
                readOnly={mode === "edit"}
                onChange={(e) => {
                  setSlugManuallyEdited(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                }}
                placeholder="uav-operations"
                className={`w-full rounded-lg border border-border-military px-3 py-2 font-mono text-sm outline-none ${
                  mode === "edit"
                    ? "bg-bg-elevated text-text-secondary"
                    : "bg-bg-primary text-text-primary focus:border-accent-red"
                }`}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Порядок в карточке
              </label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Размещение на главной
              </label>
              <select
                value={placementChoice}
                onChange={(e) =>
                  setPlacementChoice(e.target.value as PlacementChoice)
                }
                className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
              >
                <option value="existing_tier">Прикрепить к карточке раздела</option>
                {mode === "create" && (
                  <option value="new_extra_tier">
                    Создать новую карточку в «Допы»
                  </option>
                )}
                <option value="unlisted">
                  Только по прямой ссылке (вне разделов)
                </option>
              </select>
            </div>

            {placementChoice === "existing_tier" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Карточка раздела
                </label>
                <select
                  value={tierId}
                  onChange={(e) => setTierId(e.target.value)}
                  className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
                >
                  <optgroup label="Основы">
                    {basicsTiers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Допы">
                    {coreExtrasTiers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                    {customTiers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            )}
          </div>

          {mode === "create" && placementChoice === "new_extra_tier" && (
            <div className="mt-4 rounded-xl border border-border-military bg-bg-elevated p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-accent-amber">
                Параметры новой карточки «Допы»
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  type="text"
                  value={newTierTitle}
                  onChange={(e) => setNewTierTitle(e.target.value)}
                  placeholder="Название карточки"
                  className="rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
                />
                <input
                  type="text"
                  value={newTierDescription}
                  onChange={(e) => setNewTierDescription(e.target.value)}
                  placeholder="Описание карточки (по желанию)"
                  className="rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-text-secondary">
                  Требуемые роли:
                </span>
                {AVAILABLE_DISCORD_ROLES.map((r) => {
                  const active = newTierRoles.includes(r);
                  return (
                    <button
                      type="button"
                      key={r}
                      onClick={() =>
                        setNewTierRoles((prev) =>
                          prev.includes(r)
                            ? prev.filter((x) => x !== r)
                            : [...prev, r],
                        )
                      }
                      className={`cursor-pointer rounded border px-2.5 py-1 text-xs ${
                        active
                          ? "border-accent-red bg-accent-red/15 text-text-primary"
                          : "border-border-military bg-bg-primary text-text-secondary"
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === "edit" && initialManual && (
            <div className="mt-4 border-t border-border-subtle pt-3 text-xs text-text-muted">
              {initialManual.testId
                ? `К статье привязан тест (${initialManual.testId}), поэтому её нельзя удалить.`
                : "Справочный материал, без теста."}
            </div>
          )}
        </div>
      )}

      {/* Snippet Toolbar */}
      {layout !== "preview" && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-border-military bg-bg-card px-3 py-2">
          <ToolbarBtn label="H2" onClick={() => insertAtCursor("\n## ", "", "Заголовок")} />
          <ToolbarBtn label="H3" onClick={() => insertAtCursor("\n### ", "", "Подзаголовок")} />
          <ToolbarBtn label="Жирный" onClick={() => insertAtCursor("**", "**", "текст")} />
          <ToolbarBtn label="Курсив" onClick={() => insertAtCursor("*", "*", "текст")} />
          <ToolbarBtn label="Ссылка" onClick={() => insertAtCursor("[", "](https://)", "текст")} />
          <span className="mx-1 h-4 w-px bg-border-military" />
          <ToolbarBtn label="Инфо" onClick={() => insertAtCursor("\n> ", "", "Примечание")} />
          <ToolbarBtn label="Внимание" onClick={() => insertAtCursor("\n> ⚠ ", "", "Предупреждение")} />
          <ToolbarBtn label="Важно" onClick={() => insertAtCursor("\n> 🔴 ", "", "Критически важно")} />
          <span className="mx-1 h-4 w-px bg-border-military" />
          <ToolbarBtn
            label="Пример"
            onClick={() =>
              insertAtCursor(
                '\n```example\n"Пример радиообмена"\n```\n',
              )
            }
          />
          <ToolbarBtn
            label="Шаги"
            onClick={() =>
              insertAtCursor("\n```steps\nПервый шаг\nВторой шаг\n```\n")
            }
          />
          <ToolbarBtn
            label="Ряд фото"
            onClick={() =>
              insertAtCursor(
                '\n<div class="image-row">\n\n![Подпись 1](/manuals/...)\n\n![Подпись 2](/manuals/...)\n\n</div>\n',
              )
            }
          />
          <ToolbarBtn label="YouTube" onClick={insertYoutube} />

          <div className="relative">
            <ToolbarBtn
              label="Формация ▾"
              onClick={() => setFormationMenuOpen((o) => !o)}
            />
            {formationMenuOpen && (
              <div className="absolute left-0 top-full z-30 mt-1 w-56 rounded-xl border border-border-military bg-bg-card p-1.5 shadow-xl">
                {animations.length > 0 ? (
                  animations.map((gif) => (
                    <button
                      key={gif}
                      type="button"
                      onClick={() => insertFormation(gif)}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs text-text-primary hover:bg-bg-card-hover"
                    >
                      <span>{gif}</span>
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-2 text-xs text-text-muted">
                    GIF не найдены
                  </p>
                )}
              </div>
            )}
          </div>

          <span className="mx-1 h-4 w-px bg-border-military" />
          <ToolbarBtn
            label={uploading ? "Загрузка..." : "Загрузить изображение"}
            accent
            onClick={() => imageInputRef.current?.click()}
          />
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadImageFile(f);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {/* Main Split / Single Pane */}
      <div
        className={`grid gap-4 ${
          layout === "split" ? "lg:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {layout !== "preview" && (
          <div className="flex flex-col">
            <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
              <span>Markdown (можно вставлять картинки из буфера или перетаскивать)</span>
              <span>{markdown.length} симв.</span>
            </div>
            <textarea
              ref={textareaRef}
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              onPaste={handlePaste}
              onDrop={handleDrop}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              className={`min-h-[68vh] w-full resize-y rounded-2xl border bg-bg-card p-5 font-mono text-[13px] leading-relaxed text-text-primary outline-none transition-colors ${
                dragActive
                  ? "border-accent-red bg-accent-red/5"
                  : "border-border-military focus:border-text-muted"
              }`}
            />
          </div>
        )}

        {layout !== "editor" && (
          <div className="flex flex-col">
            <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
              <span>Предпросмотр (как на портале)</span>
              <span>Разделов H2: {headingCount}</span>
            </div>
            <div className="min-h-[68vh] max-h-[78vh] overflow-y-auto rounded-2xl border border-border-military bg-bg-primary p-6">
              {previewHtml ? (
                <MarkdownManual html={previewHtml} />
              ) : (
                <p className="text-sm text-text-muted">
                  Начните вводить текст слева, чтобы увидеть предпросмотр.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Revision History Drawer */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70"
          onClick={() => {
            setHistoryOpen(false);
            setSelectedRevision(null);
          }}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col border-l border-border-military bg-bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <h2
                className="text-lg font-bold text-text-primary"
                style={{ fontFamily: "var(--font-roboto-slab), serif" }}
              >
                История версий
              </h2>
              <button
                type="button"
                onClick={() => {
                  setHistoryOpen(false);
                  setSelectedRevision(null);
                }}
                className="cursor-pointer text-sm text-text-secondary hover:text-text-primary"
              >
                Закрыть
              </button>
            </div>

            <div className="grid flex-1 overflow-hidden md:grid-cols-2">
              <div className="overflow-y-auto border-b border-border-subtle p-3 md:border-b-0 md:border-r">
                {revisions.length === 0 ? (
                  <p className="p-3 text-sm text-text-muted">
                    Сохранённых версий пока нет.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {revisions.map((rev) => {
                      const active = selectedRevision?.id === rev.id;
                      return (
                        <button
                          key={rev.id}
                          type="button"
                          onClick={() => void openRevision(rev.id)}
                          className={`w-full cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? "border-accent-red bg-accent-red/10"
                              : "border-border-subtle bg-bg-elevated hover:border-border-military"
                          }`}
                        >
                          <p className="text-xs font-semibold text-text-primary">
                            {formatMskDate(rev.savedAt)}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-text-secondary">
                            {rev.title}
                          </p>
                          {rev.savedBy && (
                            <p className="mt-0.5 text-[11px] text-text-muted">
                              Автор: {rev.savedBy}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col overflow-hidden p-4">
                {loadingRevision ? (
                  <p className="text-sm text-text-muted">Загрузка версии...</p>
                ) : selectedRevision ? (
                  <>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-text-primary">
                          {selectedRevision.title}
                        </p>
                        <p className="text-xs text-text-muted">
                          {formatMskDate(selectedRevision.savedAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => loadRevisionIntoEditor(selectedRevision)}
                        title="Текст появится в редакторе. Игроки увидят его только после публикации."
                        className="cursor-pointer rounded-lg bg-accent-red px-3 py-1.5 text-xs font-bold text-white hover:bg-accent-red-dark"
                      >
                        Загрузить в редактор
                      </button>
                    </div>
                    <pre className="flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border-military bg-bg-primary p-3 font-mono text-xs text-text-secondary">
                      {selectedRevision.markdown}
                    </pre>
                  </>
                ) : (
                  <p className="text-sm text-text-muted">
                    Выберите версию слева, чтобы посмотреть её и при необходимости загрузить в редактор.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  label,
  onClick,
  accent = false,
}: {
  label: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
        accent
          ? "bg-accent-red/15 text-accent-red hover:bg-accent-red/25"
          : "bg-bg-elevated text-text-secondary hover:bg-bg-card-hover hover:text-text-primary"
      }`}
    >
      {label}
    </button>
  );
}

function MenuItem({
  label,
  hint,
  danger = false,
  onClick,
}: {
  label: string;
  hint?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-bg-card-hover ${
        danger ? "text-[#e06c60]" : "text-text-primary"
      }`}
    >
      <span className="font-medium">{label}</span>
      {hint && <span className="mt-0.5 block text-[11px] text-text-muted">{hint}</span>}
    </button>
  );
}

function MenuLink({ href, label, hint }: { href: string; label: string; hint?: string }) {
  return (
    <Link
      href={href}
      target="_blank"
      role="menuitem"
      className="block w-full rounded-lg px-3 py-2 text-left text-xs text-text-primary transition-colors hover:bg-bg-card-hover"
    >
      <span className="font-medium">{label} ↗</span>
      {hint && <span className="mt-0.5 block text-[11px] text-text-muted">{hint}</span>}
    </Link>
  );
}

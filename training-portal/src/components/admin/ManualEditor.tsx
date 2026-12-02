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

  const [title, setTitle] = useState(initialManual?.title ?? "");
  const [slug, setSlug] = useState(initialManual?.slug ?? "");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(mode === "edit");
  const [markdown, setMarkdown] = useState(
    initialManual?.markdown ??
      `## Введение\n\nНачните писать материал здесь.\n`,
  );
  const [status, setStatus] = useState<ManualStatus>(
    initialManual?.status ?? "draft",
  );
  const [placementChoice, setPlacementChoice] = useState<PlacementChoice>(() => {
    if (initialManual) {
      return initialManual.placement === "unlisted" ? "unlisted" : "existing_tier";
    }
    return defaultPlacement === "unlisted" ? "unlisted" : "existing_tier";
  });
  const [tierId, setTierId] = useState<string>(
    initialManual?.tierId ?? defaultTierId ?? coreTiers[0]?.id ?? "basic",
  );
  const [sortOrder, setSortOrder] = useState<number>(
    initialManual?.sortOrder ?? 100,
  );
  const customTiers = initialCustomTiers;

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
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null,
  );

  // Saved baseline for dirty check
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify({
      title: initialManual?.title ?? "",
      slug: initialManual?.slug ?? "",
      markdown:
        initialManual?.markdown ??
        `## Введение\n\nНачните писать материал здесь.\n`,
      status: initialManual?.status ?? "draft",
      placementChoice:
        initialManual?.placement === "unlisted" || defaultPlacement === "unlisted"
          ? "unlisted"
          : "existing_tier",
      tierId:
        initialManual?.tierId ?? defaultTierId ?? coreTiers[0]?.id ?? "basic",
      sortOrder: initialManual?.sortOrder ?? 100,
    }),
  );

  const isDirty = useMemo(() => {
    if (mode === "create" && placementChoice === "new_extra_tier" && newTierTitle) {
      return true;
    }
    return (
      JSON.stringify({
        title,
        slug,
        markdown,
        status,
        placementChoice,
        tierId,
        sortOrder,
      }) !== savedSnapshot
    );
  }, [
    mode,
    placementChoice,
    newTierTitle,
    title,
    slug,
    markdown,
    status,
    tierId,
    sortOrder,
    savedSnapshot,
  ]);

  // Revision drawer state
  const [revisions, setRevisions] =
    useState<CmsManualRevisionSummary[]>(initialRevisions);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedRevision, setSelectedRevision] =
    useState<CmsManualRevision | null>(null);
  const [loadingRevision, setLoadingRevision] = useState(false);
  const [restoringRevision, setRestoringRevision] = useState(false);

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
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (isDirty) {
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

  const handleSave = useCallback(async () => {
    if (saving) return;
    if (!title.trim()) {
      showToast("err", "Укажите заголовок статьи");
      return;
    }
    if (mode === "create" && !slug.trim()) {
      showToast("err", "Укажите URL-идентификатор (slug)");
      return;
    }
    if (
      mode === "create" &&
      placementChoice === "new_extra_tier" &&
      !newTierTitle.trim()
    ) {
      showToast("err", "Укажите название новой карточки «Допы»");
      return;
    }

    setSaving(true);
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
            status,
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
            title: title.trim(),
            markdown,
            status,
            placement,
            tierId: placement === "tier" ? tierId : null,
            sortOrder,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Не удалось сохранить статью");
        return;
      }

      setRevisions(data.revisions ?? []);
      setSavedSnapshot(
        JSON.stringify({
          title: data.manual.title,
          slug: data.manual.slug,
          markdown: data.manual.markdown,
          status: data.manual.status,
          placementChoice:
            data.manual.placement === "unlisted" ? "unlisted" : "existing_tier",
          tierId: data.manual.tierId ?? tierId,
          sortOrder: data.manual.sortOrder,
        }),
      );
      showToast("ok", "Сохранено");
      router.refresh();
    } catch {
      showToast("err", "Ошибка сети при сохранении");
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    title,
    mode,
    slug,
    placementChoice,
    newTierTitle,
    newTierDescription,
    newTierRoles,
    markdown,
    status,
    tierId,
    sortOrder,
    initialManual,
    router,
  ]);

  // Ctrl+S / Cmd+S shortcut
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave]);

  async function handleDelete() {
    if (!initialManual || initialManual.isCore) return;
    if (!confirm(`Удалить статью «${initialManual.title}»?`)) return;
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

  async function restoreRevision(revId: number) {
    if (!initialManual) return;
    if (!confirm("Восстановить выбранную версию? Текущий текст останется в истории версий.")) {
      return;
    }
    setRestoringRevision(true);
    try {
      const res = await fetch(
        `/api/admin/manuals/${encodeURIComponent(initialManual.slug)}/revisions/${revId}/restore`,
        { method: "POST" },
      );
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Не удалось восстановить версию");
        return;
      }
      setTitle(data.manual.title);
      setMarkdown(data.manual.markdown);
      setRevisions(data.revisions ?? []);
      setSavedSnapshot(
        JSON.stringify({
          title: data.manual.title,
          slug: data.manual.slug,
          markdown: data.manual.markdown,
          status: data.manual.status,
          placementChoice:
            data.manual.placement === "unlisted" ? "unlisted" : "existing_tier",
          tierId: data.manual.tierId ?? tierId,
          sortOrder: data.manual.sortOrder,
        }),
      );
      setSelectedRevision(null);
      setHistoryOpen(false);
      showToast("ok", "Версия восстановлена");
    } finally {
      setRestoringRevision(false);
    }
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-military bg-bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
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
          {isDirty && (
            <span className="rounded-full bg-accent-amber/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent-amber">
              Не сохранено
            </span>
          )}
          {toast && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                toast.kind === "ok"
                  ? "bg-success/15 text-[#76e176]"
                  : "bg-failure/15 text-[#f08b80]"
              }`}
            >
              {toast.text}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status toggle */}
          <div className="flex overflow-hidden rounded-lg border border-border-military bg-bg-primary text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStatus("draft")}
              className={`cursor-pointer px-3 py-1.5 transition-colors ${
                status === "draft"
                  ? "bg-accent-amber/20 text-accent-amber"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Черновик
            </button>
            <button
              type="button"
              onClick={() => setStatus("published")}
              className={`cursor-pointer px-3 py-1.5 transition-colors ${
                status === "published"
                  ? "bg-success/20 text-[#76e176]"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Опубликовано
            </button>
          </div>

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

          {mode === "edit" && (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
            >
              История ({revisions.length})
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadMd}
            className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            Скачать .md
          </button>

          <button
            type="button"
            onClick={() => mdInputRef.current?.click()}
            className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
          >
            Загрузить .md
          </button>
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

          {mode === "edit" && initialManual && (
            <Link
              href={`/manual/${initialManual.slug}`}
              target="_blank"
              className="rounded-lg border border-border-military bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
            >
              Открыть статью
            </Link>
          )}

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="cursor-pointer rounded-lg bg-accent-red px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-accent-red-dark disabled:opacity-50"
          >
            {saving
              ? "Сохранение..."
              : mode === "create"
                ? "Создать статью"
                : "Сохранить"}
          </button>
        </div>
      </div>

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
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3 text-xs text-text-muted">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Статус теста:{" "}
                  {initialManual.testId
                    ? `привязан (${initialManual.testId})`
                    : "нет теста (справочный материал)"}
                </span>
                <span>·</span>
                <span>Последнее сохранение: {formatMskDate(initialManual.updatedAt)}</span>
              </div>
              {!initialManual.isCore && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="cursor-pointer rounded border border-failure/40 px-3 py-1 text-xs font-medium text-[#e06c60] hover:bg-failure/15"
                >
                  Удалить статью
                </button>
              )}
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
                        disabled={restoringRevision}
                        onClick={() => void restoreRevision(selectedRevision.id)}
                        className="cursor-pointer rounded-lg bg-accent-red px-3 py-1.5 text-xs font-bold text-white hover:bg-accent-red-dark disabled:opacity-50"
                      >
                        {restoringRevision ? "Откат..." : "Восстановить"}
                      </button>
                    </div>
                    <pre className="flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border-military bg-bg-primary p-3 font-mono text-xs text-text-secondary">
                      {selectedRevision.markdown}
                    </pre>
                  </>
                ) : (
                  <p className="text-sm text-text-muted">
                    Выберите версию слева для просмотра и отката.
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

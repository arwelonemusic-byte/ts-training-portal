"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CmsManual, CmsTab, CmsTier, TierSettings } from "@/lib/cms/types";
import { pluralQuestions } from "@/lib/plural";
import CardSettingsDialog from "./CardSettingsDialog";
import { DragHandle, SortableItem, SortableList } from "./Sortable";

const UNLISTED = "__unlisted__";
const TAB_STORAGE_KEY = "admin:active-tab";

interface AdminDashboardProps {
  initialManuals: CmsManual[];
  initialTabs: CmsTab[];
  initialTiers: CmsTier[];
  roleChoices: string[];
}

const relativeFormat = new Intl.RelativeTimeFormat("ru", { numeric: "auto" });

/** «5 минут назад», «вчера», «3 дня назад»; full date after a month. */
function formatWhen(iso: string): string {
  const diffSec = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diffSec);
  if (abs < 60) return "только что";
  if (abs < 3600) return relativeFormat.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return relativeFormat.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 30) return relativeFormat.format(Math.round(diffSec / 86400), "day");
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

async function send(url: string, method: string, body?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return data.error ?? "Не удалось сохранить изменения";
  } catch {
    return "Ошибка сети — изменения не сохранены";
  }
}

export default function AdminDashboard({
  initialManuals,
  initialTabs,
  initialTiers,
  roleChoices,
}: AdminDashboardProps) {
  const router = useRouter();
  const [manuals, setManuals] = useState(initialManuals);
  const [tabs, setTabs] = useState(initialTabs);
  const [tiers, setTiers] = useState(initialTiers);
  const [activeTabId, setActiveTabId] = useState(initialTabs[0]?.id ?? UNLISTED);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ tier: CmsTier | null } | null>(null);
  const [tabMenuOpen, setTabMenuOpen] = useState(false);
  const tabMenuRef = useRef<HTMLDivElement>(null);

  // Come back to the tab you were on after editing an article.
  useEffect(() => {
    const saved = sessionStorage.getItem(TAB_STORAGE_KEY);
    if (saved && (saved === UNLISTED || initialTabs.some((t) => t.id === saved))) {
      setActiveTabId(saved);
    }
  }, [initialTabs]);

  function selectTab(id: string) {
    setActiveTabId(id);
    setTabMenuOpen(false);
    sessionStorage.setItem(TAB_STORAGE_KEY, id);
  }

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(id);
  }, [notice]);

  useEffect(() => {
    if (!tabMenuOpen) return;
    function onDown(e: MouseEvent) {
      if (tabMenuRef.current && !tabMenuRef.current.contains(e.target as Node)) {
        setTabMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setTabMenuOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [tabMenuOpen]);

  /** Runs a structure change; on failure shows the error and calls `rollback`. */
  async function apply(request: Promise<string | null>, rollback?: () => void) {
    setError(null);
    const err = await request;
    if (err) {
      rollback?.();
      setError(err);
      return false;
    }
    router.refresh();
    return true;
  }

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const tabTiers = tiers.filter((t) => t.tabId === activeTabId);
  const unlisted = manuals.filter((m) => m.placement === "unlisted" || !m.tierId);
  const manualsIn = (tierId: string) =>
    manuals
      .filter((m) => m.placement === "tier" && m.tierId === tierId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  const articleCountIn = (tierId: string) =>
    manuals.filter((m) => m.tierId === tierId || m.draft?.tierId === tierId).length;

  // ── Tabs ────────────────────────────────────────────────────────────

  async function addTab() {
    const title = prompt("Название новой вкладки:")?.trim();
    if (!title) return;
    setError(null);
    try {
      const res = await fetch("/api/admin/tabs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Не удалось создать вкладку");
        return;
      }
      setTabs((prev) => [...prev, data.tab]);
      selectTab(data.tab.id);
      setNotice("Вкладка создана. Игроки увидят её, когда в ней появится карточка со статьёй.");
      router.refresh();
    } catch {
      setError("Ошибка сети — вкладка не создана");
    }
  }

  async function renameTab(tab: CmsTab) {
    setTabMenuOpen(false);
    const title = prompt("Новое название вкладки:", tab.title)?.trim();
    if (!title || title === tab.title) return;
    const before = tabs;
    setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, title } : t)));
    await apply(send(`/api/admin/tabs/${encodeURIComponent(tab.id)}`, "PUT", { title }), () =>
      setTabs(before),
    );
  }

  async function moveTab(tab: CmsTab, delta: -1 | 1) {
    setTabMenuOpen(false);
    const index = tabs.findIndex((t) => t.id === tab.id);
    const target = index + delta;
    if (target < 0 || target >= tabs.length) return;
    const before = tabs;
    const next = [...tabs];
    [next[index], next[target]] = [next[target], next[index]];
    setTabs(next);
    await apply(send("/api/admin/tabs/order", "PUT", { ids: next.map((t) => t.id) }), () =>
      setTabs(before),
    );
  }

  async function deleteTab(tab: CmsTab) {
    setTabMenuOpen(false);
    if (!confirm(`Удалить вкладку «${tab.title}»?`)) return;
    const ok = await apply(send(`/api/admin/tabs/${encodeURIComponent(tab.id)}`, "DELETE"));
    if (ok) {
      const rest = tabs.filter((t) => t.id !== tab.id);
      setTabs(rest);
      selectTab(rest[0]?.id ?? UNLISTED);
      setNotice("Вкладка удалена");
    }
  }

  // ── Cards ───────────────────────────────────────────────────────────

  async function reorderCards(ids: string[]) {
    const before = tiers;
    const order = new Map(ids.map((id, i) => [id, (i + 1) * 10]));
    setTiers((prev) =>
      prev
        .map((t) => (order.has(t.id) ? { ...t, sortOrder: order.get(t.id)! } : t))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    );
    await apply(
      send(`/api/admin/tabs/${encodeURIComponent(activeTabId)}/tiers/order`, "PUT", { ids }),
      () => setTiers(before),
    );
  }

  async function saveCard(settings: TierSettings): Promise<string | null> {
    const editing = dialog?.tier;
    try {
      const res = await fetch(
        editing ? `/api/admin/tiers/${encodeURIComponent(editing.id)}` : "/api/admin/tiers",
        {
          method: editing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(settings),
        },
      );
      const data = await res.json();
      if (!res.ok) return data.error ?? "Не удалось сохранить карточку";
      const saved = data.tier as CmsTier;
      setTiers((prev) =>
        (editing ? prev.map((t) => (t.id === saved.id ? saved : t)) : [...prev, saved]).sort(
          (a, b) => a.sortOrder - b.sortOrder,
        ),
      );
      setDialog(null);
      setNotice(editing ? "Карточка сохранена" : "Карточка создана");
      if (saved.tabId !== activeTabId) selectTab(saved.tabId);
      router.refresh();
      return null;
    } catch {
      return "Ошибка сети — карточка не сохранена";
    }
  }

  async function deleteCard(): Promise<string | null> {
    const tier = dialog?.tier;
    if (!tier) return null;
    const err = await send(`/api/admin/tiers/${encodeURIComponent(tier.id)}`, "DELETE");
    if (err) return err;
    setTiers((prev) => prev.filter((t) => t.id !== tier.id));
    setDialog(null);
    setNotice("Карточка удалена");
    router.refresh();
    return null;
  }

  async function setCardHidden(tier: CmsTier, hidden: boolean) {
    const before = tiers;
    setTiers((prev) => prev.map((t) => (t.id === tier.id ? { ...t, hidden } : t)));
    const settings: TierSettings = {
      tabId: tier.tabId,
      title: tier.title,
      description: tier.description,
      requiredRoles: tier.requiredRoles,
      grantsRole: tier.grantsRole,
      botRoles: tier.botRoles,
      requiresInGameConfirmation: tier.requiresInGameConfirmation,
      hidden,
    };
    const ok = await apply(
      send(`/api/admin/tiers/${encodeURIComponent(tier.id)}`, "PUT", settings),
      () => setTiers(before),
    );
    if (ok) {
      setNotice(hidden ? `«${tier.title}» скрыта с портала` : `«${tier.title}» снова на портале`);
    }
  }

  // ── Articles ────────────────────────────────────────────────────────

  async function reorderArticles(tierId: string, slugs: string[]) {
    const before = manuals;
    const order = new Map(slugs.map((slug, i) => [slug, (i + 1) * 10]));
    setManuals((prev) =>
      prev.map((m) =>
        order.has(m.slug) && m.tierId === tierId ? { ...m, sortOrder: order.get(m.slug)! } : m,
      ),
    );
    await apply(
      send(`/api/admin/tiers/${encodeURIComponent(tierId)}/manuals/order`, "PUT", { ids: slugs }),
      () => setManuals(before),
    );
  }

  function renderArticle(m: CmsManual, sortable: boolean) {
    const test = m.draft ? m.draft.test : m.test;
    const row = (
      <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated py-2 pl-1.5 pr-3 transition-colors hover:border-border-military">
        {sortable ? (
          <DragHandle label={`Переместить статью «${m.title}»`} />
        ) : (
          <span className="w-2" />
        )}
        <Link
          href={`/admin/manuals/${m.slug}`}
          className="group min-w-0 flex-1 py-1"
          title="Открыть в редакторе"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-[15px] font-semibold text-text-primary group-hover:text-accent-red">
              {m.draft?.title ?? m.title}
            </span>
            {m.status === "published" ? (
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-[#76e176]">
                Опубликовано
              </span>
            ) : (
              <span className="rounded-full bg-accent-amber/15 px-2 py-0.5 text-[11px] font-semibold text-accent-amber">
                Черновик
              </span>
            )}
            {m.status === "published" && m.draft && (
              <span
                className="rounded-full border border-accent-amber/50 px-2 py-0.5 text-[11px] font-semibold text-accent-amber"
                title="Правки сохранены, но ещё не опубликованы — игроки видят прежнюю версию"
              >
                Есть неопубликованные изменения
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-xs text-text-muted">
            {test ? `Тест · ${pluralQuestions(test.questions.length)}` : "Без теста"}
            {" · "}
            изменено {formatWhen(m.updatedAt)}
            {m.updatedBy && m.updatedBy !== "system-seed" ? `, ${m.updatedBy}` : ""}
          </span>
        </Link>
        <Link
          href={`/manual/${m.slug}`}
          target="_blank"
          title="Открыть на портале"
          aria-label={`Открыть «${m.title}» на портале`}
          className="shrink-0 rounded-lg px-2 py-1 text-sm text-text-muted hover:bg-bg-card-hover hover:text-text-primary"
        >
          ↗
        </Link>
      </div>
    );
    return sortable ? (
      <SortableItem key={m.slug} id={m.slug}>
        {row}
      </SortableItem>
    ) : (
      <div key={m.slug}>{row}</div>
    );
  }

  function renderCard(tier: CmsTier) {
    const items = manualsIn(tier.id);
    const published = items.some((m) => m.status === "published");
    const empty = !published && !tier.description.trim();
    return (
      <SortableItem key={tier.id} id={tier.id}>
        <section
          className={`rounded-2xl border p-3 ${
            tier.hidden
              ? "border-dashed border-border-military bg-bg-card/50"
              : "border-border-military bg-bg-card"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <DragHandle label={`Переместить карточку «${tier.title}»`} />
            <div className="min-w-0 flex-1">
              <h3
                className={`flex flex-wrap items-center gap-2 text-lg font-bold ${
                  tier.hidden ? "text-text-secondary" : "text-text-primary"
                }`}
                style={{ fontFamily: "var(--font-roboto-slab), serif" }}
              >
                {tier.title}
                {tier.hidden && (
                  <span className="rounded-full border border-accent-amber/50 px-2 py-0.5 font-sans text-[11px] font-semibold text-accent-amber">
                    Скрыта с портала
                  </span>
                )}
              </h3>
              <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-text-muted">
                <span>
                  {tier.requiredRoles.length > 0
                    ? `Открыта для: ${tier.requiredRoles.join(", ")}`
                    : "Открыта всем"}
                </span>
                {tier.botRoles.length > 0 && <span>Выдаёт: {tier.botRoles.join(", ")}</span>}
                {empty && !tier.hidden && (
                  <span className="text-accent-amber">
                    Скрыта от игроков: нет опубликованных статей
                  </span>
                )}
              </p>
            </div>
            <Link
              href={`/admin/manuals/new?tierId=${encodeURIComponent(tier.id)}`}
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-accent-red hover:bg-accent-red/10"
            >
              + Статья
            </Link>
            <button
              type="button"
              onClick={() => void setCardHidden(tier, !tier.hidden)}
              title={
                tier.hidden
                  ? "Вернуть карточку на главную"
                  : "Временно убрать карточку с главной, ничего не удаляя"
              }
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
            >
              {tier.hidden ? "Показать" : "Скрыть"}
            </button>
            <button
              type="button"
              onClick={() => setDialog({ tier })}
              className="cursor-pointer rounded-lg border border-border-military bg-bg-elevated px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary"
            >
              Настроить
            </button>
          </div>

          <div className="mt-2 space-y-1.5 pl-8">
            {items.length > 0 ? (
              <SortableList
                id={`articles-${tier.id}`}
                items={items}
                getId={(m) => m.slug}
                onReorder={(slugs) => void reorderArticles(tier.id, slugs)}
              >
                {(m) => renderArticle(m, true)}
              </SortableList>
            ) : (
              <p className="py-1 text-xs text-text-muted">
                В карточке пока нет статей.{" "}
                <Link
                  href={`/admin/manuals/new?tierId=${encodeURIComponent(tier.id)}`}
                  className="text-accent-red hover:underline"
                >
                  Добавить статью
                </Link>
              </p>
            )}
          </div>
        </section>
      </SortableItem>
    );
  }

  const newArticleHref =
    activeTabId === UNLISTED
      ? "/admin/manuals/new?placement=unlisted"
      : tabTiers[0]
        ? `/admin/manuals/new?tierId=${encodeURIComponent(tabTiers[0].id)}`
        : "/admin/manuals/new";

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-text-muted transition-colors hover:text-text-secondary"
          >
            ← На главную
          </Link>
          <h1
            className="text-3xl font-bold text-text-primary"
            style={{ fontFamily: "var(--font-roboto-slab), serif" }}
          >
            Управление статьями
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-text-secondary">
            Вкладки, карточки и статьи — так, как их видят игроки. Порядок меняется
            перетаскиванием за ⋮⋮. Изменения вкладок и карточек сразу видны на портале, а
            текст статей — после публикации.
          </p>
        </div>
        <Link
          href={newArticleHref}
          className="rounded-lg bg-accent-red px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-red-dark"
        >
          + Новая статья
        </Link>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-1 border-b border-border-military">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              className="relative flex items-center"
              ref={active ? tabMenuRef : undefined}
            >
              <button
                type="button"
                onClick={() => selectTab(tab.id)}
                aria-current={active ? "page" : undefined}
                className={`cursor-pointer border-b-2 px-3 pb-2.5 pt-1 text-lg font-bold transition-colors ${
                  active
                    ? "border-text-primary text-text-primary"
                    : "border-transparent text-text-primary/35 hover:text-text-primary"
                }`}
                style={{ fontFamily: "var(--font-roboto-slab), serif" }}
              >
                {tab.title}
              </button>
              {active && (
                <>
                  <button
                    type="button"
                    onClick={() => setTabMenuOpen((o) => !o)}
                    aria-label={`Действия с вкладкой «${tab.title}»`}
                    aria-haspopup="menu"
                    aria-expanded={tabMenuOpen}
                    className="mb-1.5 cursor-pointer rounded px-1.5 py-0.5 text-text-muted hover:bg-bg-card-hover hover:text-text-primary"
                  >
                    ⋯
                  </button>
                  {tabMenuOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full z-30 mt-1 w-60 rounded-xl border border-border-military bg-bg-card p-1.5 shadow-xl"
                    >
                      <TabMenuItem label="Переименовать" onClick={() => void renameTab(tab)} />
                      <TabMenuItem
                        label="← Сдвинуть левее"
                        disabled={tabs[0]?.id === tab.id}
                        onClick={() => void moveTab(tab, -1)}
                      />
                      <TabMenuItem
                        label="Сдвинуть правее →"
                        disabled={tabs[tabs.length - 1]?.id === tab.id}
                        onClick={() => void moveTab(tab, 1)}
                      />
                      <div className="my-1 h-px bg-border-subtle" />
                      <TabMenuItem
                        label="Удалить вкладку"
                        hint={
                          tabTiers.length > 0
                            ? "Сначала удалите или перенесите её карточки"
                            : undefined
                        }
                        danger
                        disabled={tabTiers.length > 0 || tabs.length === 1}
                        onClick={() => void deleteTab(tab)}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => void addTab()}
          className="mb-1.5 ml-1 cursor-pointer rounded-lg px-2.5 py-1 text-sm font-semibold text-text-muted hover:bg-bg-card-hover hover:text-text-primary"
        >
          + Вкладка
        </button>
        <button
          type="button"
          onClick={() => selectTab(UNLISTED)}
          aria-current={activeTabId === UNLISTED ? "page" : undefined}
          className={`ml-auto cursor-pointer border-b-2 px-3 pb-2.5 pt-1 text-sm font-semibold transition-colors ${
            activeTabId === UNLISTED
              ? "border-text-secondary text-text-secondary"
              : "border-transparent text-text-muted hover:text-text-secondary"
          }`}
        >
          Вне разделов ({unlisted.length})
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-failure/40 bg-failure/10 px-4 py-3 text-sm text-[#f08b80]"
        >
          {error}
        </div>
      )}

      {activeTabId === UNLISTED ? (
        <div>
          <p className="mb-3 text-sm text-text-secondary">
            Эти статьи не показываются на главной — открыть их можно только по прямой
            ссылке. Чтобы поставить статью в карточку, выберите карточку в настройках
            статьи.
          </p>
          <div className="space-y-1.5">
            {unlisted.length > 0 ? (
              unlisted.map((m) => renderArticle(m, false))
            ) : (
              <p className="text-sm text-text-muted">Таких статей нет.</p>
            )}
          </div>
        </div>
      ) : (
        activeTab && (
          <div className="space-y-3">
            {tabTiers.length > 0 ? (
              <SortableList
                id={`cards-${activeTab.id}`}
                items={tabTiers}
                getId={(t) => t.id}
                onReorder={(ids) => void reorderCards(ids)}
              >
                {(tier) => renderCard(tier)}
              </SortableList>
            ) : (
              <p className="rounded-2xl border border-dashed border-border-military p-6 text-center text-sm text-text-muted">
                Во вкладке пока нет карточек.
              </p>
            )}
            <button
              type="button"
              onClick={() => setDialog({ tier: null })}
              className="w-full cursor-pointer rounded-2xl border border-dashed border-border-military py-3 text-sm font-semibold text-text-secondary transition-colors hover:border-text-muted hover:text-text-primary"
            >
              + Карточка во вкладке «{activeTab.title}»
            </button>
          </div>
        )
      )}

      {notice && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-success/40 bg-bg-card px-4 py-2.5 text-sm font-semibold text-[#76e176] shadow-xl"
        >
          {notice}
        </div>
      )}

      {dialog && (
        <CardSettingsDialog
          tier={dialog.tier}
          defaultTabId={activeTabId === UNLISTED ? (tabs[0]?.id ?? "") : activeTabId}
          tabs={tabs}
          roleChoices={roleChoices}
          articleCount={dialog.tier ? articleCountIn(dialog.tier.id) : 0}
          onSave={saveCard}
          onDelete={deleteCard}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function TabMenuItem({
  label,
  hint,
  danger = false,
  disabled = false,
  onClick,
}: {
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-bg-card-hover disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? "text-[#e06c60]" : "text-text-primary"
      }`}
    >
      <span className="font-medium">{label}</span>
      {hint && <span className="mt-0.5 block text-[11px] text-text-muted">{hint}</span>}
    </button>
  );
}

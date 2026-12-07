"use client";

import { useState } from "react";
import Link from "next/link";
import type { CmsCustomTier, CmsManual } from "@/lib/cms/types";
import type { CoreTierMeta } from "@/lib/cms/store";
import { AVAILABLE_DISCORD_ROLES } from "@/lib/cms/slug";

interface AdminDashboardProps {
  initialManuals: CmsManual[];
  initialCustomTiers: CmsCustomTier[];
  coreTiers: CoreTierMeta[];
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

export default function AdminDashboard({
  initialManuals,
  initialCustomTiers,
  coreTiers,
}: AdminDashboardProps) {
  const [manuals, setManuals] = useState<CmsManual[]>(initialManuals);
  const [customTiers, setCustomTiers] = useState<CmsCustomTier[]>(initialCustomTiers);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // New / edit custom tier modal state
  const [tierFormOpen, setTierFormOpen] = useState(false);
  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [tierTitle, setTierTitle] = useState("");
  const [tierDescription, setTierDescription] = useState("");
  const [tierRoles, setTierRoles] = useState<string[]>([]);
  const [tierSortOrder, setTierSortOrder] = useState(100);

  function openNewTierForm() {
    setEditingTierId(null);
    setTierTitle("");
    setTierDescription("");
    setTierRoles([]);
    setTierSortOrder(100 + customTiers.length * 10);
    setTierFormOpen(true);
    setError(null);
  }

  function openEditTierForm(tier: CmsCustomTier) {
    setEditingTierId(tier.id);
    setTierTitle(tier.title);
    setTierDescription(tier.description);
    setTierRoles(tier.requiredRoles);
    setTierSortOrder(tier.sortOrder);
    setTierFormOpen(true);
    setError(null);
  }

  function toggleRole(role: string) {
    setTierRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  }

  async function saveTier(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusyKey("tier-form");
    try {
      const url = editingTierId
        ? `/api/admin/tiers/${encodeURIComponent(editingTierId)}`
        : "/api/admin/tiers";
      const method = editingTierId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tierTitle,
          description: tierDescription,
          requiredRoles: tierRoles,
          sortOrder: tierSortOrder,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Не удалось сохранить карточку");
        return;
      }
      if (editingTierId) {
        setCustomTiers((prev) =>
          prev.map((t) => (t.id === editingTierId ? data.tier : t)),
        );
      } else {
        setCustomTiers((prev) => [...prev, data.tier]);
      }
      setTierFormOpen(false);
    } catch {
      setError("Ошибка сети при сохранении карточки");
    } finally {
      setBusyKey(null);
    }
  }

  async function deleteTier(tier: CmsCustomTier) {
    if (
      !confirm(
        `Удалить карточку «${tier.title}»? Статьи внутри неё останутся доступны по прямой ссылке (вне разделов).`,
      )
    ) {
      return;
    }
    setError(null);
    setBusyKey(`del-tier-${tier.id}`);
    try {
      const res = await fetch(`/api/admin/tiers/${encodeURIComponent(tier.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Не удалось удалить карточку");
        return;
      }
      setCustomTiers((prev) => prev.filter((t) => t.id !== tier.id));
      setManuals((prev) =>
        prev.map((m) =>
          m.tierId === tier.id ? { ...m, placement: "unlisted", tierId: null } : m,
        ),
      );
    } catch {
      setError("Ошибка сети при удалении карточки");
    } finally {
      setBusyKey(null);
    }
  }

  async function deleteManual(manual: CmsManual) {
    if (!confirm(`Удалить статью «${manual.title}»? Это действие необратимо.`)) {
      return;
    }
    setError(null);
    setBusyKey(`del-manual-${manual.slug}`);
    try {
      const res = await fetch(
        `/api/admin/manuals/${encodeURIComponent(manual.slug)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Не удалось удалить статью");
        return;
      }
      setManuals((prev) => prev.filter((m) => m.slug !== manual.slug));
    } catch {
      setError("Ошибка сети при удалении статьи");
    } finally {
      setBusyKey(null);
    }
  }

  const basicsTiers = coreTiers.filter((t) => t.group === "basics");
  const coreExtrasTiers = coreTiers.filter((t) => t.group === "extras");
  const unlistedManuals = manuals.filter(
    (m) => m.placement === "unlisted" || !m.tierId,
  );

  function manualsForTier(tierId: string): CmsManual[] {
    return manuals
      .filter((m) => m.placement === "tier" && m.tierId === tierId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  function renderManualRow(m: CmsManual) {
    return (
      <div
        key={m.slug}
        className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-3 transition-colors hover:border-border-military sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/manuals/${m.slug}`}
              className="truncate text-base font-semibold text-text-primary hover:text-accent-red"
              style={{ fontFamily: "var(--font-roboto-slab), serif" }}
            >
              {m.title}
            </Link>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                m.status === "published"
                  ? "bg-success/15 text-[#76e176]"
                  : "bg-accent-amber/15 text-accent-amber"
              }`}
            >
              {m.status === "published" ? "Опубликовано" : "Черновик"}
            </span>
            {m.status === "published" && m.draft && (
              <span
                className="rounded-full border border-accent-amber/50 px-2 py-0.5 text-[11px] font-semibold text-accent-amber"
                title="Правки сохранены, но ещё не опубликованы — игроки видят прежнюю версию"
              >
                Есть неопубликованные изменения
              </span>
            )}
            {m.testId && (
              <span className="rounded-full border border-border-military px-2 py-0.5 text-[11px] text-text-secondary">
                Тест: {m.testId}
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-text-muted">
            <span className="font-mono">/manual/{m.slug}</span>
            <span>·</span>
            <span>Порядок: {m.sortOrder}</span>
            <span>·</span>
            <span>Обновлено: {formatMskDate(m.updatedAt)}</span>
            {m.updatedBy && <span>({m.updatedBy})</span>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={`/manual/${m.slug}`}
            target="_blank"
            className="rounded-lg border border-border-military bg-bg-card px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
          >
            Открыть
          </Link>
          <Link
            href={`/admin/manuals/${m.slug}`}
            className="rounded-lg bg-accent-red px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-accent-red-dark"
          >
            Редактировать
          </Link>
          {!m.isCore && (
            <button
              onClick={() => deleteManual(m)}
              disabled={busyKey === `del-manual-${m.slug}`}
              className="rounded-lg border border-failure/40 px-2.5 py-1.5 text-xs font-medium text-[#e06c60] transition-colors hover:bg-failure/15 disabled:opacity-50"
            >
              Удалить
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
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
          <p className="mt-1 text-sm text-text-secondary">
            Редактирование методичек, создание новых статей и карточек раздела «Допы».
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={openNewTierForm}
            className="cursor-pointer rounded-lg border border-border-military bg-bg-card px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-card-hover"
          >
            + Новая карточка «Допы»
          </button>
          <Link
            href="/admin/manuals/new"
            className="rounded-lg bg-accent-red px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-accent-red-dark"
          >
            + Новая статья
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-failure/40 bg-failure/10 px-4 py-3 text-sm text-[#f08b80]">
          {error}
        </div>
      )}

      {tierFormOpen && (
        <form
          onSubmit={saveTier}
          className="mb-8 rounded-2xl border border-border-military bg-bg-card p-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2
              className="text-lg font-bold text-text-primary"
              style={{ fontFamily: "var(--font-roboto-slab), serif" }}
            >
              {editingTierId
                ? "Редактировать карточку «Допы»"
                : "Новая карточка в разделе «Допы»"}
            </h2>
            <button
              type="button"
              onClick={() => setTierFormOpen(false)}
              className="text-xs text-text-secondary hover:text-text-primary"
            >
              Закрыть
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Название карточки
              </label>
              <input
                type="text"
                required
                value={tierTitle}
                onChange={(e) => setTierTitle(e.target.value)}
                placeholder="Например: Медицина и эвакуация"
                className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Порядок сортировки
              </label>
              <input
                type="number"
                value={tierSortOrder}
                onChange={(e) => setTierSortOrder(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Описание
            </label>
            <textarea
              rows={2}
              value={tierDescription}
              onChange={(e) => setTierDescription(e.target.value)}
              placeholder="Краткое описание раздела на главной странице"
              className="w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red"
            />
          </div>

          <div className="mt-4">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Требуемые роли Discord (необязательно)
            </label>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_DISCORD_ROLES.map((role) => {
                const active = tierRoles.includes(role);
                return (
                  <button
                    type="button"
                    key={role}
                    onClick={() => toggleRole(role)}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-accent-red bg-accent-red/15 text-text-primary"
                        : "border-border-military bg-bg-primary text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTierFormOpen(false)}
              className="rounded-lg border border-border-military px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={busyKey === "tier-form"}
              className="cursor-pointer rounded-lg bg-accent-red px-4 py-2 text-sm font-bold text-white hover:bg-accent-red-dark disabled:opacity-50"
            >
              {busyKey === "tier-form" ? "Сохранение..." : "Сохранить карточку"}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-10">
        {/* Основы */}
        <section>
          <h2
            className="mb-4 text-xl font-bold text-text-primary"
            style={{ fontFamily: "var(--font-roboto-slab), serif" }}
          >
            Основы
          </h2>
          <div className="space-y-4">
            {basicsTiers.map((tier) => {
              const items = manualsForTier(tier.id);
              return (
                <div
                  key={tier.id}
                  className="rounded-2xl border border-border-military bg-bg-card p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-text-secondary">
                      {tier.title}
                    </h3>
                    <Link
                      href={`/admin/manuals/new?tierId=${encodeURIComponent(tier.id)}`}
                      className="text-xs font-medium text-accent-red hover:underline"
                    >
                      + Добавить статью
                    </Link>
                  </div>
                  {items.length > 0 ? (
                    <div className="space-y-2">{items.map(renderManualRow)}</div>
                  ) : (
                    <p className="text-xs text-text-muted">Нет привязанных статей</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Допы */}
        <section>
          <h2
            className="mb-4 text-xl font-bold text-text-primary"
            style={{ fontFamily: "var(--font-roboto-slab), serif" }}
          >
            Допы
          </h2>
          <div className="space-y-4">
            {coreExtrasTiers.map((tier) => {
              const items = manualsForTier(tier.id);
              return (
                <div
                  key={tier.id}
                  className="rounded-2xl border border-border-military bg-bg-card p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-text-secondary">
                      {tier.title}
                    </h3>
                    <Link
                      href={`/admin/manuals/new?tierId=${encodeURIComponent(tier.id)}`}
                      className="text-xs font-medium text-accent-red hover:underline"
                    >
                      + Добавить статью
                    </Link>
                  </div>
                  {items.length > 0 ? (
                    <div className="space-y-2">{items.map(renderManualRow)}</div>
                  ) : (
                    <p className="text-xs text-text-muted">Нет привязанных статей</p>
                  )}
                </div>
              );
            })}

            {customTiers.map((tier) => {
              const items = manualsForTier(tier.id);
              return (
                <div
                  key={tier.id}
                  className="rounded-2xl border border-border-military bg-bg-card p-4"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold uppercase tracking-wider text-text-primary">
                          {tier.title}
                        </h3>
                        <span className="rounded bg-bg-elevated px-1.5 py-0.5 text-[10px] text-text-muted">
                          Пользовательская карточка
                        </span>
                        {tier.requiredRoles.length > 0 && (
                          <span className="text-[11px] text-text-muted">
                            Роли: {tier.requiredRoles.join(", ")}
                          </span>
                        )}
                      </div>
                      {tier.description && (
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {tier.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/admin/manuals/new?tierId=${encodeURIComponent(tier.id)}`}
                        className="text-xs font-medium text-accent-red hover:underline"
                      >
                        + Статья
                      </Link>
                      <button
                        onClick={() => openEditTierForm(tier)}
                        className="rounded border border-border-military px-2 py-1 text-xs text-text-secondary hover:text-text-primary"
                      >
                        Настроить
                      </button>
                      <button
                        onClick={() => deleteTier(tier)}
                        disabled={busyKey === `del-tier-${tier.id}`}
                        className="rounded border border-failure/40 px-2 py-1 text-xs text-[#e06c60] hover:bg-failure/15 disabled:opacity-50"
                      >
                        Удалить
                      </button>
                    </div>
                  </div>
                  {items.length > 0 ? (
                    <div className="space-y-2">{items.map(renderManualRow)}</div>
                  ) : (
                    <p className="text-xs text-text-muted">
                      В этой карточке пока нет опубликованных статей (скрыта на главной).
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* По прямой ссылке */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2
              className="text-xl font-bold text-text-primary"
              style={{ fontFamily: "var(--font-roboto-slab), serif" }}
            >
              По прямой ссылке (вне разделов)
            </h2>
            <Link
              href="/admin/manuals/new?placement=unlisted"
              className="text-xs font-medium text-accent-red hover:underline"
            >
              + Добавить вне разделов
            </Link>
          </div>
          <div className="rounded-2xl border border-border-military bg-bg-card p-4">
            {unlistedManuals.length > 0 ? (
              <div className="space-y-2">{unlistedManuals.map(renderManualRow)}</div>
            ) : (
              <p className="text-xs text-text-muted">
                Нет статей, доступных только по прямой ссылке.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CmsTab, CmsTier, TierSettings } from "@/lib/cms/types";

const inputClass =
  "w-full rounded-lg border border-border-military bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-text-secondary">
        {label}
      </p>
      {children}
      {hint && <p className="mt-1.5 text-xs text-text-muted">{hint}</p>}
    </div>
  );
}

function RolePicker({
  roles,
  value,
  onChange,
}: {
  roles: string[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {roles.map((role) => {
        const active = value.includes(role);
        return (
          <button
            key={role}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange(active ? value.filter((r) => r !== role) : [...value, role])
            }
            className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              active
                ? "border-accent-red bg-accent-red/15 text-text-primary"
                : "border-border-military bg-bg-primary text-text-secondary hover:text-text-primary"
            }`}
          >
            {active ? "✓ " : ""}
            {role}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Create or edit a card. `tier` is null when creating; `articleCount` decides
 * whether the card can be deleted.
 */
export default function CardSettingsDialog({
  tier,
  defaultTabId,
  tabs,
  roleChoices,
  articleCount,
  onSave,
  onDelete,
  onClose,
}: {
  tier: CmsTier | null;
  defaultTabId: string;
  tabs: CmsTab[];
  roleChoices: string[];
  articleCount: number;
  onSave: (settings: TierSettings) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(tier?.title ?? "");
  const [description, setDescription] = useState(tier?.description ?? "");
  const [tabId, setTabId] = useState(tier?.tabId ?? defaultTabId);
  const [requiredRoles, setRequiredRoles] = useState<string[]>(tier?.requiredRoles ?? []);
  const [botRoles, setBotRoles] = useState<string[]>(tier?.botRoles ?? []);
  const [grantsRole, setGrantsRole] = useState(tier?.grantsRole ?? "");
  const [inGame, setInGame] = useState(tier?.requiresInGameConfirmation ?? false);
  const [hidden, setHidden] = useState(tier?.hidden ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Укажите название карточки");
      return;
    }
    setBusy(true);
    setError(null);
    const err = await onSave({
      tabId,
      title: title.trim(),
      description: description.trim(),
      requiredRoles,
      grantsRole: grantsRole || null,
      botRoles,
      requiresInGameConfirmation: inGame,
      hidden,
    });
    setBusy(false);
    if (err) setError(err);
  }

  async function remove() {
    if (!confirm(`Удалить карточку «${tier?.title}»?`)) return;
    setBusy(true);
    const err = await onDelete();
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-10"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-dialog-title"
        onSubmit={submit}
        className="w-full max-w-2xl rounded-2xl border border-border-military bg-bg-card p-6 shadow-2xl"
      >
        <h2
          id="card-dialog-title"
          className="mb-5 text-lg font-bold text-text-primary"
          style={{ fontFamily: "var(--font-roboto-slab), serif" }}
        >
          {tier ? `Настройки карточки «${tier.title}»` : "Новая карточка"}
        </h2>

        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Название">
            <input
              ref={titleRef}
              className={inputClass}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Медицина и эвакуация"
            />
          </Field>
          <Field label="Вкладка">
            <select className={inputClass} value={tabId} onChange={(e) => setTabId(e.target.value)}>
              {tabs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div
          className={`mt-4 flex items-start gap-3 rounded-xl border p-3 ${
            hidden ? "border-accent-amber/50 bg-accent-amber/10" : "border-border-subtle"
          }`}
        >
          <button
            type="button"
            role="switch"
            aria-checked={!hidden}
            aria-labelledby="card-visible-label"
            onClick={() => setHidden((h) => !h)}
            className={`relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
              hidden ? "bg-border-military" : "bg-success"
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                hidden ? "left-0.5" : "left-[18px]"
              }`}
            />
          </button>
          <span>
            <span id="card-visible-label" className="block text-sm font-semibold text-text-primary">
              {hidden ? "Скрыта с портала" : "Показывается на портале"}
            </span>
            <span className="block text-xs text-text-muted">
              {hidden
                ? "Игроки не видят карточку, пока вы её не покажете. Статьи по-прежнему открываются по прямой ссылке, но сдача их тестов не выдаёт роли карточки."
                : "Выключите, чтобы временно убрать карточку с главной, ничего не удаляя."}
            </span>
          </span>
        </div>

        <div className="mt-4">
          <Field
            label="Описание"
            hint="Показывается, когда игрок раскрывает карточку. Карточка без статей видна игрокам, только если у неё есть описание."
          >
            <textarea
              className={inputClass}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </div>

        <div className="mt-6 rounded-xl border border-border-subtle bg-bg-elevated p-4">
          <p className="mb-4 text-sm font-bold text-text-primary">Доступ и роли</p>
          <div className="space-y-5">
            <Field
              label="Кто может открыть карточку"
              hint={
                requiredRoles.length === 0
                  ? "Ничего не выбрано — карточка открыта всем."
                  : "Нужны все выбранные роли. Остальные игроки видят карточку закрытой."
              }
            >
              <RolePicker roles={roleChoices} value={requiredRoles} onChange={setRequiredRoles} />
            </Field>

            <Field
              label="Какие роли бот выдаст, когда игрок сдаст все тесты карточки"
              hint={
                botRoles.length === 0
                  ? "Ничего не выбрано — роль выдаёт администратор вручную."
                  : undefined
              }
            >
              <RolePicker roles={roleChoices} value={botRoles} onChange={setBotRoles} />
            </Field>

            <Field
              label="Роль, означающая, что карточка пройдена"
              hint="Игрок с этой ролью видит карточку пройденной, даже если не сдавал тесты на портале."
            >
              <select
                className={`${inputClass} sm:w-1/2`}
                value={grantsRole}
                onChange={(e) => setGrantsRole(e.target.value)}
              >
                <option value="">Нет</option>
                {roleChoices.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>

            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={inGame}
                onChange={(e) => setInGame(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E13446]"
              />
              <span>
                <span className="block text-sm text-text-primary">
                  Нужно подтверждение на игре
                </span>
                <span className="block text-xs text-text-muted">
                  В Discord после сдачи тестов напишем, что роль выдадут после проверки на игре.
                </span>
              </span>
            </label>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm text-[#f08b80]">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            {tier && (
              <button
                type="button"
                onClick={() => void remove()}
                disabled={busy || articleCount > 0}
                title={
                  articleCount > 0
                    ? "Сначала перенесите или удалите статьи этой карточки"
                    : undefined
                }
                className="cursor-pointer rounded-lg border border-failure/40 px-3 py-2 text-xs font-medium text-[#e06c60] hover:bg-failure/15 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Удалить карточку
              </button>
            )}
            {tier && articleCount > 0 && (
              <p className="mt-1 text-[11px] text-text-muted">
                Удалить можно только пустую карточку.
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-border-military px-4 py-2 text-sm text-text-secondary hover:text-text-primary"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={busy}
              className="cursor-pointer rounded-lg bg-accent-red px-4 py-2 text-sm font-bold text-white hover:bg-accent-red-dark disabled:opacity-50"
            >
              {busy ? "Сохранение..." : tier ? "Сохранить" : "Создать карточку"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

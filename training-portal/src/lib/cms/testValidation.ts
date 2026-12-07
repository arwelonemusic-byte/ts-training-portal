// Shared by the admin API and the test editor, so it must stay free of
// server-only imports.
import type { CmsTest, CmsTestQuestion } from "./types";

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

/** Option keys by position, as players see them on the answer badges. */
export const OPTION_KEYS = ["а", "б", "в", "г", "д", "е"] as const;

export type TestCheck =
  | { ok: true; test: CmsTest | null }
  | { ok: false; error: string };

/**
 * Checks a test sent by the editor and normalises it: option keys are
 * reassigned а, б, в… by position (the correct answer follows its option),
 * and texts are trimmed. `null` means the article has no test.
 */
export function checkTest(input: unknown): TestCheck {
  if (input === null || input === undefined) return { ok: true, test: null };
  if (typeof input !== "object") return { ok: false, error: "Некорректный тест" };

  const raw = input as { passThreshold?: unknown; questions?: unknown };
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    return { ok: false, error: "В тесте должен быть хотя бы один вопрос" };
  }

  const questions: CmsTestQuestion[] = [];
  const seenIds = new Set<number>();
  for (const [index, q] of raw.questions.entries()) {
    const n = index + 1;
    const item = (q ?? {}) as {
      id?: unknown;
      question?: unknown;
      options?: unknown;
      correctKey?: unknown;
    };
    const text = typeof item.question === "string" ? item.question.trim() : "";
    if (!text) return { ok: false, error: `Вопрос ${n}: введите текст вопроса` };

    if (
      !Array.isArray(item.options) ||
      item.options.length < MIN_OPTIONS ||
      item.options.length > MAX_OPTIONS
    ) {
      return {
        ok: false,
        error: `Вопрос ${n}: нужно от ${MIN_OPTIONS} до ${MAX_OPTIONS} вариантов ответа`,
      };
    }

    let correctKey: string | null = null;
    const options: CmsTestQuestion["options"] = [];
    for (const [optIndex, o] of item.options.entries()) {
      const opt = (o ?? {}) as { key?: unknown; text?: unknown };
      const optText = typeof opt.text === "string" ? opt.text.trim() : "";
      if (!optText) {
        return { ok: false, error: `Вопрос ${n}: заполните все варианты ответа` };
      }
      const key = OPTION_KEYS[optIndex];
      if (opt.key === item.correctKey) correctKey = key;
      options.push({ key, text: optText });
    }
    if (!correctKey) {
      return { ok: false, error: `Вопрос ${n}: отметьте правильный ответ` };
    }

    let id = Number.isInteger(item.id) ? Number(item.id) : 0;
    if (id <= 0 || seenIds.has(id)) id = 0; // assigned below
    if (id) seenIds.add(id);
    questions.push({ id, question: text, options, correctKey });
  }

  // New questions get ids after the highest one in use.
  let nextId = Math.max(0, ...seenIds) + 1;
  for (const q of questions) {
    if (!q.id) q.id = nextId++;
  }

  const threshold = Number(raw.passThreshold);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > questions.length) {
    return {
      ok: false,
      error: `Проходной балл должен быть от 1 до ${questions.length}`,
    };
  }

  return { ok: true, test: { passThreshold: threshold, questions } };
}

/** About 80 % of the questions, rounded up, but at least 1. */
export function suggestedThreshold(questionCount: number): number {
  return Math.max(1, Math.min(questionCount, Math.ceil(questionCount * 0.8)));
}

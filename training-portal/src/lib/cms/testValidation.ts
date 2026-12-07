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
      multiple?: unknown;
      correctKeys?: unknown;
    };
    const multiple = item.multiple === true;
    const wanted = multiple
      ? new Set(Array.isArray(item.correctKeys) ? item.correctKeys : [])
      : new Set([item.correctKey]);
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

    // The correct answers follow their options when keys are renumbered.
    const correct: string[] = [];
    const options: CmsTestQuestion["options"] = [];
    for (const [optIndex, o] of item.options.entries()) {
      const opt = (o ?? {}) as { key?: unknown; text?: unknown };
      const optText = typeof opt.text === "string" ? opt.text.trim() : "";
      if (!optText) {
        return { ok: false, error: `Вопрос ${n}: заполните все варианты ответа` };
      }
      const key = OPTION_KEYS[optIndex];
      if (typeof opt.key === "string" && wanted.has(opt.key)) correct.push(key);
      options.push({ key, text: optText });
    }
    if (correct.length === 0) {
      return {
        ok: false,
        error: multiple
          ? `Вопрос ${n}: отметьте правильные ответы`
          : `Вопрос ${n}: отметьте правильный ответ`,
      };
    }

    let id = Number.isInteger(item.id) ? Number(item.id) : 0;
    if (id <= 0 || seenIds.has(id)) id = 0; // assigned below
    if (id) seenIds.add(id);
    questions.push(
      multiple
        ? { id, question: text, options, multiple: true, correctKeys: correct }
        : { id, question: text, options, correctKey: correct[0] },
    );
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

/** Every option a question accepts: one for single-answer questions. */
export function correctKeysOf(q: CmsTestQuestion): string[] {
  if (q.multiple) return q.correctKeys ?? [];
  return q.correctKey ? [q.correctKey] : [];
}

/**
 * The options a player picked, from a submitted answer (one key, or a list
 * for a multiple-answer question): unknown keys and repeats are dropped.
 */
export function selectedKeysOf(q: CmsTestQuestion, answer: unknown): string[] {
  const raw: unknown[] = q.multiple ? (Array.isArray(answer) ? answer : []) : [answer];
  return q.options.map((o) => o.key).filter((k) => raw.includes(k));
}

/**
 * Right only if the player picked exactly the correct options: for a
 * multiple-answer question, missing one or adding a wrong one fails it.
 */
export function isAnswerCorrect(q: CmsTestQuestion, selected: string[]): boolean {
  const correct = correctKeysOf(q);
  return (
    correct.length > 0 &&
    selected.length === correct.length &&
    correct.every((k) => selected.includes(k))
  );
}

/** About 80 % of the questions, rounded up, but at least 1. */
export function suggestedThreshold(questionCount: number): number {
  return Math.max(1, Math.min(questionCount, Math.ceil(questionCount * 0.8)));
}

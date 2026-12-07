"use client";

import type { CmsTest, CmsTestQuestion } from "@/lib/cms/types";
import {
  correctKeysOf,
  MAX_OPTIONS,
  MIN_OPTIONS,
  OPTION_KEYS,
  suggestedThreshold,
} from "@/lib/cms/testValidation";
import { DragHandle, SortableItem, SortableList } from "./Sortable";

const inputClass =
  "w-full rounded-lg border bg-bg-primary px-3 py-2 text-sm text-text-primary outline-none focus:border-accent-red";

/** Questions not saved yet get negative ids; the server assigns real ones. */
function nextTempId(questions: CmsTestQuestion[]): number {
  return Math.min(0, ...questions.map((q) => q.id)) - 1;
}

/** A key not used by the question's other options (keys are renumbered on save). */
function freeKey(question: CmsTestQuestion): string {
  const used = new Set(question.options.map((o) => o.key));
  return OPTION_KEYS.find((k) => !used.has(k)) ?? `k${Date.now()}`;
}

function blankQuestion(id: number): CmsTestQuestion {
  return {
    id,
    question: "",
    options: OPTION_KEYS.slice(0, 4).map((key) => ({ key, text: "" })),
    correctKey: "",
  };
}

/** What is wrong with one question, in words, or null. */
function questionProblem(q: CmsTestQuestion): string | null {
  if (!q.question.trim()) return "Введите текст вопроса";
  if (q.options.some((o) => !o.text.trim())) return "Заполните все варианты ответа";
  const correct = correctKeysOf(q);
  if (!q.options.some((o) => correct.includes(o.key))) {
    return q.multiple ? "Отметьте правильные ответы" : "Отметьте правильный ответ";
  }
  return null;
}

/** Switches the question type, keeping the answers already marked where it can. */
function withType(q: CmsTestQuestion, multiple: boolean): CmsTestQuestion {
  const { correctKey, correctKeys, multiple: _wasMultiple, ...rest } = q;
  void _wasMultiple;
  if (multiple) {
    return { ...rest, multiple: true, correctKeys: correctKey ? [correctKey] : correctKeys ?? [] };
  }
  // Back to one answer: the first marked option stays correct.
  const first = q.options.find((o) => (correctKeys ?? []).includes(o.key))?.key;
  return { ...rest, correctKey: first ?? correctKey ?? "" };
}

/** Marks or unmarks an option as correct. */
function toggleCorrect(q: CmsTestQuestion, key: string): CmsTestQuestion {
  if (!q.multiple) return { ...q, correctKey: key };
  const keys = q.correctKeys ?? [];
  return {
    ...q,
    correctKeys: keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key],
  };
}

function TypeSwitch({
  multiple,
  index,
  onChange,
}: {
  multiple: boolean;
  index: number;
  onChange: (multiple: boolean) => void;
}) {
  const choices = [
    { value: false, label: "Один ответ" },
    { value: true, label: "Несколько ответов" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={`Тип вопроса ${index + 1}`}
      className="flex rounded-lg border border-border-military p-0.5"
    >
      {choices.map((c) => {
        const active = c.value === multiple;
        return (
          <button
            key={c.label}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => !active && onChange(c.value)}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              active
                ? "bg-accent-red/20 font-semibold text-text-primary"
                : "text-text-muted hover:text-text-primary"
            }`}
          >
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

export default function TestEditor({
  test,
  onChange,
  showProblems,
}: {
  test: CmsTest | null;
  onChange: (next: CmsTest | null) => void;
  /** Highlight incomplete questions (after a failed save). */
  showProblems: boolean;
}) {
  if (!test) {
    return (
      <div className="rounded-2xl border border-dashed border-border-military p-10 text-center">
        <p className="text-base font-semibold text-text-primary">У статьи нет теста</p>
        <p className="mx-auto mt-2 max-w-lg text-sm text-text-secondary">
          С тестом статья засчитывается в прохождение карточки: когда игрок сдаст все
          тесты карточки, бот выдаст роль (если она указана в настройках карточки).
          Без теста статья — справочный материал.
        </p>
        <button
          type="button"
          onClick={() => onChange({ passThreshold: 1, questions: [blankQuestion(-1)] })}
          className="mt-5 cursor-pointer rounded-lg bg-accent-red px-4 py-2 text-sm font-bold text-white hover:bg-accent-red-dark"
        >
          + Добавить тест
        </button>
      </div>
    );
  }

  const total = test.questions.length;

  function update(questions: CmsTestQuestion[], threshold = test!.passThreshold) {
    const n = questions.length;
    onChange({
      questions,
      passThreshold: Math.max(1, Math.min(n, threshold)),
    });
  }

  function updateQuestion(id: number, patch: (q: CmsTestQuestion) => CmsTestQuestion) {
    update(test!.questions.map((q) => (q.id === id ? patch(q) : q)));
  }

  function addQuestion() {
    const questions = [...test!.questions, blankQuestion(nextTempId(test!.questions))];
    // Keep the pass mark at the suggested share if it was there before.
    const wasSuggested = test!.passThreshold === suggestedThreshold(total);
    update(questions, wasSuggested ? suggestedThreshold(questions.length) : test!.passThreshold);
  }

  function removeQuestion(id: number) {
    if (total === 1) return;
    const q = test!.questions.find((x) => x.id === id);
    if (q?.question.trim() && !confirm(`Удалить вопрос «${q.question.trim().slice(0, 60)}»?`)) {
      return;
    }
    update(test!.questions.filter((x) => x.id !== id));
  }

  function removeTest() {
    if (
      !confirm(
        "Удалить тест целиком? Игроки перестанут его видеть после публикации статьи. Уже сданные результаты сохранятся.",
      )
    ) {
      return;
    }
    onChange(null);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-military bg-bg-card px-4 py-3">
        <label className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
          <span>Чтобы сдать, нужно правильных ответов:</span>
          <input
            type="number"
            min={1}
            max={total}
            value={test.passThreshold}
            onChange={(e) => update(test.questions, Number(e.target.value) || 1)}
            className="w-16 rounded-lg border border-border-military bg-bg-primary px-2 py-1 text-center text-sm font-bold text-text-primary outline-none focus:border-accent-red"
          />
          <span>
            из {total}
            <span className="ml-1 text-text-muted">
              ({Math.round((test.passThreshold / total) * 100)}%)
            </span>
          </span>
        </label>
        <button
          type="button"
          onClick={removeTest}
          className="cursor-pointer rounded-lg border border-failure/40 px-3 py-1.5 text-xs font-medium text-[#e06c60] hover:bg-failure/15"
        >
          Удалить тест
        </button>
      </div>

      <div className="space-y-3">
        <SortableList
          id="test-questions"
          items={test.questions}
          getId={(q) => `q${q.id}`}
          onReorder={(ids) =>
            update(ids.map((id) => test.questions.find((q) => `q${q.id}` === id)!))
          }
        >
          {(q, index) => {
            const problem = showProblems ? questionProblem(q) : null;
            return (
              <SortableItem key={q.id} id={`q${q.id}`}>
                <section
                  className={`rounded-2xl border bg-bg-card p-4 ${
                    problem ? "border-failure/60" : "border-border-military"
                  }`}
                >
                  <div className="mb-3 flex items-center gap-2">
                    <DragHandle label={`Переместить вопрос ${index + 1}`} />
                    <h3 className="flex-1 text-sm font-bold uppercase tracking-wider text-text-secondary">
                      Вопрос {index + 1}
                    </h3>
                    <TypeSwitch
                      multiple={q.multiple === true}
                      index={index}
                      onChange={(multiple) => updateQuestion(q.id, (x) => withType(x, multiple))}
                    />
                    <button
                      type="button"
                      onClick={() => removeQuestion(q.id)}
                      disabled={total === 1}
                      title={total === 1 ? "В тесте должен остаться хотя бы один вопрос" : undefined}
                      className="cursor-pointer rounded-lg px-2 py-1 text-xs text-text-muted hover:bg-failure/15 hover:text-[#e06c60] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Удалить вопрос
                    </button>
                  </div>

                  <textarea
                    value={q.question}
                    onChange={(e) => updateQuestion(q.id, (x) => ({ ...x, question: e.target.value }))}
                    placeholder="Текст вопроса"
                    rows={2}
                    aria-label={`Текст вопроса ${index + 1}`}
                    className={`${inputClass} resize-y text-base font-medium ${
                      showProblems && !q.question.trim() ? "border-failure/60" : "border-border-military"
                    }`}
                  />

                  <fieldset className="mt-3">
                    <legend className="mb-2 text-xs text-text-muted">
                      {q.multiple
                        ? "Варианты ответа — отметьте все правильные. Ответ засчитается, только если игрок выберет все правильные и ни одного лишнего."
                        : "Варианты ответа — отметьте правильный"}
                    </legend>
                    <div className="space-y-2">
                      {q.options.map((o, optIndex) => {
                        const correct = correctKeysOf(q).includes(o.key);
                        return (
                          <div key={o.key} className="flex items-center gap-2">
                            <label
                              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border text-sm font-bold uppercase transition-colors ${
                                q.multiple ? "rounded-md" : "rounded-full"
                              } ${
                                correct
                                  ? "border-success bg-success/20 text-[#76e176]"
                                  : "border-border-military text-text-secondary hover:border-text-muted"
                              }`}
                              title={
                                correct
                                  ? q.multiple
                                    ? "Правильный ответ — нажмите, чтобы снять отметку"
                                    : "Правильный ответ"
                                  : "Отметить как правильный"
                              }
                            >
                              <input
                                type={q.multiple ? "checkbox" : "radio"}
                                name={`correct-${q.id}`}
                                checked={correct}
                                onChange={() => updateQuestion(q.id, (x) => toggleCorrect(x, o.key))}
                                className="sr-only"
                                aria-label={`Вариант ${OPTION_KEYS[optIndex]} — правильный ответ`}
                              />
                              {correct ? "✓" : OPTION_KEYS[optIndex]}
                            </label>
                            <input
                              type="text"
                              value={o.text}
                              onChange={(e) =>
                                updateQuestion(q.id, (x) => ({
                                  ...x,
                                  options: x.options.map((y) =>
                                    y.key === o.key ? { ...y, text: e.target.value } : y,
                                  ),
                                }))
                              }
                              placeholder={`Вариант ${OPTION_KEYS[optIndex]}`}
                              aria-label={`Вариант ответа ${OPTION_KEYS[optIndex]}`}
                              className={`${inputClass} ${
                                correct ? "border-success/50" : "border-border-military"
                              } ${showProblems && !o.text.trim() ? "!border-failure/60" : ""}`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(q.id, (x) => ({
                                  ...x,
                                  options: x.options.filter((y) => y.key !== o.key),
                                  ...(x.multiple
                                    ? { correctKeys: (x.correctKeys ?? []).filter((k) => k !== o.key) }
                                    : { correctKey: x.correctKey === o.key ? "" : x.correctKey }),
                                }))
                              }
                              disabled={q.options.length <= MIN_OPTIONS}
                              aria-label={`Удалить вариант ${OPTION_KEYS[optIndex]}`}
                              title={
                                q.options.length <= MIN_OPTIONS
                                  ? `Нужно хотя бы ${MIN_OPTIONS} варианта`
                                  : "Удалить вариант"
                              }
                              className="h-9 w-9 shrink-0 cursor-pointer rounded-lg text-text-muted hover:bg-failure/15 hover:text-[#e06c60] disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    {q.options.length < MAX_OPTIONS && (
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(q.id, (x) => ({
                            ...x,
                            options: [...x.options, { key: freeKey(x), text: "" }],
                          }))
                        }
                        className="mt-2 cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-text-secondary hover:bg-bg-card-hover hover:text-text-primary"
                      >
                        + Вариант ответа
                      </button>
                    )}
                  </fieldset>

                  {problem && (
                    <p role="alert" className="mt-2 text-xs text-[#f08b80]">
                      {problem}
                    </p>
                  )}
                </section>
              </SortableItem>
            );
          }}
        </SortableList>
      </div>

      <button
        type="button"
        onClick={addQuestion}
        className="mt-3 w-full cursor-pointer rounded-2xl border border-dashed border-border-military py-3 text-sm font-semibold text-text-secondary transition-colors hover:border-text-muted hover:text-text-primary"
      >
        + Добавить вопрос
      </button>
    </div>
  );
}

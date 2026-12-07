import { describe, expect, it } from "vitest";
import { checkTest, isAnswerCorrect, selectedKeysOf } from "./testValidation";
import type { CmsTestQuestion } from "./types";

const options = (n: number) =>
  ["а", "б", "в", "г"].slice(0, n).map((key) => ({ key, text: `Вариант ${key}` }));

describe("checkTest", () => {
  it("keeps single-answer questions as they were", () => {
    const r = checkTest({
      passThreshold: 1,
      questions: [{ id: 1, question: "Q", options: options(3), correctKey: "б" }],
    });
    expect(r.ok && r.test?.questions[0]).toEqual({
      id: 1,
      question: "Q",
      options: options(3),
      correctKey: "б",
    });
  });

  it("stores every correct option of a multiple-answer question, renumbered", () => {
    const r = checkTest({
      passThreshold: 1,
      questions: [
        {
          id: 1,
          question: "Q",
          multiple: true,
          // Option "б" was removed in the editor, so "в" and "г" move up.
          options: [
            { key: "а", text: "A" },
            { key: "в", text: "C" },
            { key: "г", text: "D" },
          ],
          correctKeys: ["а", "г"],
        },
      ],
    });
    expect(r.ok && r.test?.questions[0]).toEqual({
      id: 1,
      question: "Q",
      multiple: true,
      options: [
        { key: "а", text: "A" },
        { key: "б", text: "C" },
        { key: "в", text: "D" },
      ],
      correctKeys: ["а", "в"],
    });
  });

  it("refuses a multiple-answer question with nothing marked", () => {
    const r = checkTest({
      passThreshold: 1,
      questions: [{ id: 1, question: "Q", multiple: true, options: options(3), correctKeys: [] }],
    });
    expect(r).toEqual({ ok: false, error: "Вопрос 1: отметьте правильные ответы" });
  });
});

describe("grading", () => {
  const single: CmsTestQuestion = { id: 1, question: "Q", options: options(3), correctKey: "б" };
  const multi: CmsTestQuestion = {
    id: 2,
    question: "Q",
    options: options(4),
    multiple: true,
    correctKeys: ["а", "в"],
  };
  const grade = (q: CmsTestQuestion, answer: unknown) =>
    isAnswerCorrect(q, selectedKeysOf(q, answer));

  it("grades single-answer questions", () => {
    expect(grade(single, "б")).toBe(true);
    expect(grade(single, "а")).toBe(false);
    expect(grade(single, ["б"])).toBe(false);
    expect(grade(single, undefined)).toBe(false);
  });

  it("needs exactly the correct options on a multiple-answer question", () => {
    expect(grade(multi, ["в", "а"])).toBe(true);
    expect(grade(multi, ["а", "а", "в"])).toBe(true);
    expect(grade(multi, ["а"])).toBe(false);
    expect(grade(multi, ["а", "в", "г"])).toBe(false);
    expect(grade(multi, ["а", "б", "в", "г"])).toBe(false);
    expect(grade(multi, "а")).toBe(false);
    expect(grade(multi, [])).toBe(false);
  });
});

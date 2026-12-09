"use client";

import { useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/context/UserContext";

type TransitionPhase = "idle" | "exit" | "enter";

/** A question as the player sees it: no correct answer. */
export interface PlayerQuestion {
  id: number;
  question: string;
  options: { key: string; text: string }[];
  /** Several options can be right; the player is told so. */
  multiple: boolean;
}

export default function TestClient({
  testId,
  title,
  questions,
}: {
  testId: string;
  title: string;
  questions: PlayerQuestion[];
}) {
  const router = useRouter();
  const { refreshUser } = useUser();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string | string[]>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [phase, setPhase] = useState<TransitionPhase>("idle");
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const transitionToNext = useCallback(
    (nextIndex: number) => {
      if (prefersReducedMotion) {
        setCurrentIndex(nextIndex);
        setSelected([]);
        return;
      }

      clearTimeout(timeoutRef.current);
      setPhase("exit");

      timeoutRef.current = setTimeout(() => {
        setCurrentIndex(nextIndex);
        setSelected([]);
        // Start at offset position (no transition)
        setPhase("enter");

        // Next frame: animate to final position
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setPhase("idle");
          });
        });
      }, 200);
    },
    [prefersReducedMotion],
  );

  const question = questions[currentIndex];
  const total = questions.length;
  const isLast = currentIndex === total - 1;
  const progress = ((currentIndex + 1) / total) * 100;

  const hasAnswer = selected.length > 0;

  function handleSelect(key: string) {
    if (!question.multiple) {
      setSelected([key]);
      return;
    }
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  async function handleNext() {
    if (!hasAnswer || isSubmitting) return;

    const newAnswers = {
      ...answers,
      [question.id]: question.multiple ? selected : selected[0],
    };
    setAnswers(newAnswers);

    if (isLast) {
      // Graded on the server, which holds the correct answers.
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const res = await fetch("/api/test-results", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ testId, answers: newAnswers }),
        });
        if (!res.ok) {
          throw new Error(`Server responded with ${res.status}`);
        }
        const result = await res.json();
        sessionStorage.setItem("lastTestResult", JSON.stringify(result));
        // The bot gives roles before answering, so reading them now unlocks
        // the next card without a page reload, and re-saves the shared login
        // cookie with the new roles for TS Hub.
        await refreshUser();
        router.push(`/results?test=${encodeURIComponent(testId)}`);
      } catch (err) {
        console.error("Failed to submit test:", err);
        setSubmitError("Не удалось отправить ответы. Проверьте соединение и попробуйте ещё раз.");
        setIsSubmitting(false);
      }
    } else {
      transitionToNext(currentIndex + 1);
    }
  }

  return (
    <div className="mx-auto px-6" style={{ maxWidth: '640px', paddingTop: '49px', paddingBottom: '49px' }}>
      {/* Header */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <h1
          className="text-[20px] font-bold text-text-primary"
          style={{ fontFamily: "var(--font-roboto-slab), serif" }}
        >
          Тест: {title}
        </h1>

        {/* Progress */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <span className="text-[16px] font-medium" style={{ color: 'rgba(255,255,255,0.6)' }}>
            Вопрос {currentIndex + 1} из {total}
          </span>
          <div className="overflow-hidden" style={{ height: '8px', borderRadius: '14px', backgroundColor: '#2a2a2a' }}>
            <div
              className="transition-all duration-300"
              style={{
                height: '100%',
                width: `${progress}%`,
                borderRadius: '14px',
                backgroundColor: '#e13346',
              }}
            />
          </div>
        </div>
      </div>

      {/* Question + Options */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '32px',
          marginTop: '48px',
          transition: phase === 'enter' ? 'none' : 'opacity 200ms cubic-bezier(0.25, 1, 0.5, 1), transform 200ms cubic-bezier(0.25, 1, 0.5, 1)',
          opacity: phase === 'exit' || phase === 'enter' ? 0 : 1,
          transform:
            phase === 'exit'
              ? 'translateX(-24px)'
              : phase === 'enter'
                ? 'translateX(24px)'
                : 'translateX(0)',
        }}
      >
        <h2
          className="font-bold text-text-primary"
          style={{ fontFamily: "var(--font-roboto-slab), serif", fontSize: '24px', lineHeight: '1.3' }}
        >
          {question.question}
        </h2>

        {question.multiple && (
          <p
            className="font-medium"
            style={{ marginTop: '-16px', fontSize: '15px', lineHeight: '22px', color: '#FFCA4F' }}
          >
            Можно выбрать несколько вариантов ответа
          </p>
        )}

        {/* Options */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {question.options.map((option) => {
            const isSelected = selected.includes(option.key);
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelect(option.key)}
                className={`test-answer-card text-left${isSelected ? ' selected' : ''}`}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '16px',
                  padding: '20px',
                  borderRadius: '8px',
                }}
              >
                {/* Letter badge */}
                <span
                  className="shrink-0 text-[16px] font-bold"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    backgroundColor: isSelected ? '#2a2a2a' : 'white',
                    color: isSelected ? 'white' : '#2a2a2a',
                    textTransform: 'uppercase',
                  }}
                >
                  {question.multiple && isSelected ? "✓" : option.key}
                </span>

                {/* Answer text */}
                <span
                  className="text-[16px] font-medium leading-[22px]"
                  style={{
                    flex: '1 1 0',
                    paddingTop: '5px',
                    paddingBottom: '5px',
                    color: isSelected ? '#2a2a2a' : 'white',
                  }}
                >
                  {option.text}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Next button */}
      <div style={{ marginTop: '32px' }}>
        <button
          onClick={handleNext}
          disabled={!hasAnswer || phase !== 'idle' || isSubmitting}
          className="w-full text-center text-[13px] font-black transition-all duration-150"
          style={{
            padding: '14px 16px',
            borderRadius: '8px',
            backgroundColor: hasAnswer ? '#E13346' : '#2a2a2a',
            color: hasAnswer ? 'white' : 'rgba(255,255,255,0.3)',
            cursor: hasAnswer ? 'pointer' : 'not-allowed',
          }}
        >
          {isLast ? (isSubmitting ? "Отправка..." : "Завершить тест") : "Следующий вопрос"}
        </button>
        {submitError && (
          <p role="alert" className="mt-3 text-center text-sm text-[#f08b80]">
            {submitError}
          </p>
        )}
      </div>
    </div>
  );
}

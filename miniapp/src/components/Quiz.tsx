import { useState } from "react";
import { api } from "../api";
import { resultShareUrl } from "../share";
import type { Quiz as QuizData, QuizResult } from "../types";

interface Props {
  kind: "iq" | "eq";
  quiz: QuizData;
  onDone: () => void;
  onCancel: () => void;
}

export function QuizRunner({ kind, quiz, onDone, onCancel }: Props) {
  const questions = kind === "iq" ? quiz.iq : quiz.eq;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = questions[index];
  const progress = result ? 100 : Math.round((index / questions.length) * 100);

  async function pick(value: number) {
    if (busy || result) return;
    const next = { ...answers, [current.id]: value };
    setAnswers(next);
    setError(null);
    if (index < questions.length - 1) {
      setIndex(index + 1);
      return;
    }
    setBusy(true);
    try {
      const res = kind === "iq" ? await api.submitIq(next) : await api.submitEq(next);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Что-то пошло не так");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="screen">
        <div className="card quiz-result">
          <div className="eyebrow">{kind === "iq" ? "Твой IQ" : "Твой EQ"}</div>
          <h1 className="display result-value">{result.label}</h1>
          <p className="hint">
            {kind === "iq"
              ? `Правильных ответов: ${result.score} из ${result.max_score}`
              : `Баллов: ${result.score} из ${result.max_score}`}
          </p>
          <span className="badge badge-verified">Подтверждено тестом</span>
          <button type="button" className="btn btn-primary" onClick={onDone}>
            Продолжить
          </button>
          <a
            className="btn btn-secondary"
            href={resultShareUrl(kind, result.label)}
            target="_blank"
            rel="noreferrer"
          >
            Поделиться результатом
          </a>
        </div>
      </div>
    );
  }

  const options =
    kind === "iq"
      ? (quiz.iq[index].options ?? []).map((label, optionIndex) => ({
          value: optionIndex,
          label,
        }))
      : quiz.eq_scale.map((label, scaleIndex) => ({
          value: scaleIndex + 1,
          label,
        }));

  return (
    <div className="screen">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Назад">
          ←
        </button>
        <div className="topbar-title">{kind === "iq" ? "Тест IQ" : "Тест EQ"}</div>
        <div className="step-counter">
          {index + 1} / {questions.length}
        </div>
      </div>
      <div className="progress">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
      </div>
      <div className="card quiz-card">
        <div className="eyebrow">
          {kind === "iq" ? "Логика и закономерности" : "Насколько это про тебя?"}
        </div>
        <h2 className="quiz-question">{current.text}</h2>
        <div className={`quiz-options ${kind === "eq" ? "quiz-options-scale" : ""}`}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className="option-btn"
              disabled={busy}
              onClick={() => void pick(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {error && <div className="error-note">{error}</div>}
        {busy && <div className="hint">Считаем результат…</div>}
      </div>
      <p className="fineprint">
        Это короткий игровой тест для саморефлексии, а не клиническая диагностика.
      </p>
    </div>
  );
}

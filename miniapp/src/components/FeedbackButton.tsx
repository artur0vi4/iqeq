import { useState } from "react";
import { api } from "../api";

type Category = "idea" | "bug" | "review";

const CATEGORIES: { value: Category; label: string }[] = [
  { value: "idea", label: "Идея" },
  { value: "bug", label: "Проблема" },
  { value: "review", label: "Отзыв" },
];

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("idea");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    const clean = text.trim();
    if (clean.length < 5) {
      setError("Опиши чуть подробнее (минимум 5 символов)");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.sendFeedback(clean, category);
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    setOpen(false);
    setSent(false);
    setText("");
    setError(null);
  }

  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        Предложить идею
      </button>

      {open && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Предложить идею"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="modal card city-modal">
            {sent ? (
              <>
                <div className="eyebrow">Спасибо</div>
                <h2 className="display modal-title">Сообщение отправлено</h2>
                <p className="hint">
                  Автор читает все отзывы и пожелания. Сообщения накапливаются, и по частым темам
                  мы видим, что улучшить в первую очередь.
                </p>
                <button type="button" className="btn btn-primary" onClick={close}>
                  Отлично
                </button>
              </>
            ) : (
              <>
                <div className="eyebrow">Обратная связь</div>
                <h2 className="display modal-title">Предложить идею</h2>
                <p className="hint">
                  Что улучшить, что поменять или что не работает? Напиши — сообщение попадёт
                  автору приложения и в общую сводку отзывов.
                </p>
                <div className="chip-row">
                  {CATEGORIES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      className={`chip ${category === item.value ? "chip-active" : ""}`}
                      onClick={() => setCategory(item.value)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <textarea
                  className="feedback-textarea"
                  rows={5}
                  maxLength={1000}
                  placeholder="Например: добавьте фото в анкету…"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                {error && <div className="error-note">{error}</div>}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void submit()}
                >
                  {busy ? "Отправляем…" : "Отправить"}
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
                  Отмена
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

import { useMemo, useState } from "react";
import { api } from "../api";
import { CITIES } from "../cities";
import { requestLocation } from "../location";
import type { Profile } from "../types";

interface Props {
  hasLocation: boolean;
  compact?: boolean;
  suggestedCity?: string | null;
  onUpdated: (profile: Profile) => void;
}

export function LocationControl({ hasLocation, compact, suggestedCity, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");

  const cities = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CITIES.filter((item) => !q || item.name.toLowerCase().includes(q));
  }, [query]);

  async function share() {
    setBusy(true);
    setError(null);
    try {
      const coords = await requestLocation();
      const res = await api.setLocation(coords.lat, coords.lon);
      onUpdated(res.profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось получить геолокацию");
    } finally {
      setBusy(false);
    }
  }

  async function pickCity(name: string) {
    const option = CITIES.find((item) => item.name === name);
    if (!option) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.setLocation(option.lat, option.lon);
      onUpdated(res.profile);
      setPickerOpen(false);
      setQuery("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить город");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.clearLocation();
      onUpdated(res.profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось убрать геолокацию");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? "location-inline" : "card location-card"}>
      <div className="location-status">
        <span className="location-dot">{hasLocation ? "📍" : "🧭"}</span>
        <div>
          <div className="location-title">
            {hasLocation ? "Расстояние включено" : "Показывать расстояние?"}
          </div>
          <div className="hint">
            {hasLocation
              ? "Расстояние показываем примерное (округлённо до км). Точный адрес не хранится и никому не виден."
              : "Два способа на выбор: 📍 «Поделиться геолокацией» — точнее, работает на телефоне; 🏙 «Выбрать город» — если геолокация недоступна (например, на компьютере), расстояние посчитаем по центрам городов. Точный адрес нигде не хранится."}
          </div>
        </div>
      </div>
      <div className="location-actions">
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => void share()}
          disabled={busy}
        >
          {busy ? "…" : hasLocation ? "📍 Обновить геолокацию" : "📍 Поделиться геолокацией"}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setPickerOpen(true)}
          disabled={busy}
        >
          🏙 Выбрать город
        </button>
        {hasLocation && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => void remove()}
            disabled={busy}
          >
            Убрать
          </button>
        )}
      </div>
      {error && !pickerOpen && <div className="error-note">{error}</div>}

      {pickerOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Выбор города"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setPickerOpen(false);
          }}
        >
          <div className="modal card city-modal">
            <div className="eyebrow">Расстояние</div>
            <h2 className="display modal-title">Выбери город</h2>
            <p className="hint">
              Посчитаем примерное расстояние по центрам городов. Точный адрес нигде не хранится.
            </p>
            <input
              className="city-search"
              placeholder="Поиск города"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="city-list">
              {cities.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className={`city-option ${suggestedCity === item.name ? "city-option-suggested" : ""}`}
                  disabled={busy}
                  onClick={() => void pickCity(item.name)}
                >
                  {item.name}
                  {suggestedCity === item.name ? " · твой город" : ""}
                </button>
              ))}
              {cities.length === 0 && (
                <div className="hint">Город не найден — выбери ближайший крупный из списка.</div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPickerOpen(false)}
              disabled={busy}
            >
              Отмена
            </button>
            {error && <div className="error-note">{error}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

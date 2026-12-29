import { useState } from "react";
import { api } from "../api";
import { CITIES } from "../cities";
import { requestLocation } from "../location";
import type { Profile } from "../types";

interface Props {
  hasLocation: boolean;
  compact?: boolean;
  onUpdated: (profile: Profile) => void;
}

export function LocationControl({ hasLocation, compact, onUpdated }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState("");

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

  async function shareCity(cityName: string) {
    setCity(cityName);
    const option = CITIES.find((item) => item.name === cityName);
    if (!option) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.setLocation(option.lat, option.lon);
      onUpdated(res.profile);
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
            {hasLocation ? "Геолокация включена" : "Показывать расстояние?"}
          </div>
          <div className="hint">
            {hasLocation
              ? "Показываем только примерное расстояние (округлённо до км). Точный адрес не хранится и никому не виден."
              : "Поделись геолокацией — покажем, сколько примерно километров до человека. Точный адрес не сохраняется."}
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
          {busy ? "…" : hasLocation ? "Обновить" : "📍 Поделиться геолокацией"}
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
      <div className="location-city">
        <select
          aria-label="Выбрать город"
          value={city}
          disabled={busy}
          onChange={(e) => void shareCity(e.target.value)}
        >
          <option value="">🏙 или выбери город из списка…</option>
          {CITIES.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
        <div className="hint">
          Геолокация недоступна (например, на компьютере)? Выбери город — расстояние посчитаем
          по центрам городов.
        </div>
      </div>
      {error && <div className="error-note">{error}</div>}
    </div>
  );
}

import { useMemo, useState } from "react";
import { api } from "../api";
import { CITIES } from "../cities";
import { requestLocation } from "../location";
import type { GeoPlace, Profile } from "../types";

interface Props {
  hasLocation: boolean;
  hideDistance: boolean;
  compact?: boolean;
  suggestedCity?: string | null;
  onUpdated: (profile: Profile) => void;
}

export function LocationControl({
  hasLocation,
  hideDistance,
  compact,
  suggestedCity,
  onUpdated,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");

  const [addressOpen, setAddressOpen] = useState(false);
  const [addressQuery, setAddressQuery] = useState("");
  const [addressResults, setAddressResults] = useState<GeoPlace[] | null>(null);
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  const cities = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CITIES.filter((item) => !q || item.name.toLowerCase().includes(q));
  }, [query]);

  async function saveCoords(lat: number, lon: number): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await api.setLocation(lat, lon);
      onUpdated(res.profile);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить местоположение");
      return false;
    } finally {
      setBusy(false);
    }
  }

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
    if (await saveCoords(option.lat, option.lon)) {
      setPickerOpen(false);
      setQuery("");
    }
  }

  async function searchAddress() {
    const q = addressQuery.trim();
    if (q.length < 2) return;
    setAddressBusy(true);
    setAddressError(null);
    setAddressResults(null);
    try {
      const res = await api.searchPlaces(q);
      setAddressResults(res.items);
    } catch (e) {
      setAddressError(e instanceof Error ? e.message : "Не удалось найти адрес");
    } finally {
      setAddressBusy(false);
    }
  }

  async function pickPlace(place: GeoPlace) {
    if (await saveCoords(place.lat, place.lon)) {
      setAddressOpen(false);
      setAddressResults(null);
      setAddressQuery("");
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

  async function setHidden(hidden: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.setPrivacy(hidden);
      onUpdated(res.profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось изменить настройку приватности");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? "location-inline" : "card location-card"}>
      <div className="location-status">
        <span className="location-dot" aria-hidden="true">
          {hasLocation ? "●" : "○"}
        </span>
        <div>
          <div className="location-title">
            {hideDistance
              ? "Расстояние скрыто"
              : hasLocation
                ? "Расстояние включено"
                : "Показывать расстояние?"}
          </div>
          <div className="hint">
            {hideDistance
              ? "Режим анонимности: другие не увидят расстояние до тебя, а ты не увидишь расстояние до них. Точный адрес не хранится."
              : hasLocation
                ? "Расстояние показываем примерное (округлённо до км). Точный адрес не хранится и никому не виден."
                : "Три способа на выбор: поделись геолокацией (иногда ошибается), выбери город из списка или впиши настоящий адрес вручную — например, «Москва, Тверская улица 1». Расстояние посчитаем примерное, точный адрес нигде не сохраняется."}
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
          {busy ? "…" : hasLocation ? "Обновить геолокацию" : "Поделиться геолокацией"}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setPickerOpen(true)}
          disabled={busy}
        >
          Выбрать город
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setAddressOpen(true)}
          disabled={busy}
        >
          Указать адрес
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
      {hasLocation && (
        <label className="privacy-toggle">
          <input
            type="checkbox"
            checked={hideDistance}
            disabled={busy}
            onChange={(e) => void setHidden(e.target.checked)}
          />
          <span className="privacy-toggle-text">
            <b>Скрывать расстояние от других</b>
            <span className="hint">
              Полная анонимность: никто не увидит расстояние до тебя, и ты не увидишь расстояние
              до других. Можно включить обратно в любой момент.
            </span>
          </span>
        </label>
      )}
      {error && !pickerOpen && !addressOpen && <div className="error-note">{error}</div>}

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

      {addressOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Поиск адреса"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy && !addressBusy) setAddressOpen(false);
          }}
        >
          <div className="modal card city-modal">
            <div className="eyebrow">Расстояние</div>
            <h2 className="display modal-title">Укажи адрес</h2>
            <p className="hint">
              Геолокация определилась неверно? Впиши свой настоящий адрес: город, улицу, дом.
              Найдём место и посчитаем примерное расстояние. Сам адрес нигде не сохраняется —
              только округлённые координаты.
            </p>
            <form
              className="address-form"
              onSubmit={(e) => {
                e.preventDefault();
                void searchAddress();
              }}
            >
              <input
                className="city-search"
                placeholder="Город, улица, дом"
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                maxLength={120}
              />
              <button
                type="submit"
                className="btn btn-primary btn-small"
                disabled={addressBusy || addressQuery.trim().length < 2}
              >
                {addressBusy ? "Ищем…" : "Найти"}
              </button>
            </form>
            {addressError && <div className="error-note">{addressError}</div>}
            <div className="city-list">
              {addressResults?.map((place) => (
                <button
                  key={`${place.lat}:${place.lon}:${place.label}`}
                  type="button"
                  className="city-option"
                  disabled={busy}
                  onClick={() => void pickPlace(place)}
                >
                  {place.label}
                </button>
              ))}
              {addressResults !== null && addressResults.length === 0 && !addressBusy && !addressError && (
                <div className="hint">
                  Ничего не нашлось — попробуй добавить город: «Москва, Тверская улица 1».
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setAddressOpen(false);
                setAddressError(null);
              }}
              disabled={busy || addressBusy}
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

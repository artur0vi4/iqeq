import { useRef, useState } from "react";
import { api } from "../api";
import { compressImage } from "../image";
import { PhotoImg } from "../photo";
import type { Photo, Profile } from "../types";

interface Props {
  photos: Photo[];
  onUpdated: (profile: Profile) => void;
}

const MAX_PHOTOS = 3;

export function PhotoUploader({ photos, onUpdated }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Выбери файл-изображение: JPEG, PNG или WebP");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const blob = await compressImage(file);
      const res = await api.uploadPhoto(blob);
      onUpdated(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить фото");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.deletePhoto(id);
      onUpdated(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить фото");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-block">
      <div className="photo-block-head">
        <span className="photo-label">Фото</span>
        <span className="photo-count">
          {photos.length} / {MAX_PHOTOS}
        </span>
      </div>
      <div className="photo-grid">
        {photos.map((photo, index) => (
          <div key={photo.id} className="photo-thumb">
            <PhotoImg src={photo.url} alt={`Фото ${index + 1}`} loading="lazy" />
            {index === 0 && <span className="photo-main">главное</span>}
            <button
              type="button"
              className="photo-remove"
              aria-label="Удалить фото"
              disabled={busy}
              onClick={() => void remove(photo.id)}
            >
              ×
            </button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button
            type="button"
            className="photo-add"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <span className="photo-add-plus">+</span>
            <span>{busy ? "Загружаем…" : "Добавить"}</span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => void onPick(event)}
      />
      <p className="hint">До 3 фото. Первое показывается в ленте. Видят только те, кому видна твоя анкета.</p>
      {error && <div className="error-note">{error}</div>}
    </div>
  );
}

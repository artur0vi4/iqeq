import { useEffect, useState } from "react";
import { api } from "../api";
import { PhotoImg } from "../photo";
import type { MatchCard, Meta } from "../types";
import { Avatar, LevelBadge, Loader, formatDistance } from "../ui";

export function Matches({ meta }: { meta: Meta }) {
  const [items, setItems] = useState<MatchCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .matches()
      .then((res) => {
        if (!cancelled) setItems(res.items);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Не удалось загрузить мэтчи");
        setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="screen">
      <div className="feed-header">
        <div>
          <div className="eyebrow">Взаимные симпатии</div>
          <h1 className="display page-title">Мэтчи</h1>
        </div>
      </div>

      {items === null && !error && <Loader label="Загружаем мэтчи…" />}
      {error && <div className="error-note">{error}</div>}

      {items !== null && items.length === 0 && !error && (
        <div className="card empty-state">
          <div className="eyebrow">Пока пусто</div>
          <h2 className="display">Здесь появятся взаимные симпатии</h2>
          <p className="hint">
            Когда кто-то ответит взаимностью, мэтч появится здесь — и бот пришлёт уведомление
            с контактом и ледоколом.
          </p>
        </div>
      )}

      {items !== null && items.length > 0 && (
        <div className="match-list">
          {items.map((match) => {
            const distance = formatDistance(match.distance_km);
            return (
              <article key={match.id} className="card match-card">
                <div className="person-top">
                  {match.photo_url ? (
                    <PhotoImg
                      className="avatar-photo"
                      src={match.photo_url}
                      alt={`Фото: ${match.display_name}`}
                      loading="lazy"
                    />
                  ) : (
                    <Avatar name={match.display_name} size={52} />
                  )}
                  <div className="person-head">
                    <div className="person-name display">
                      {match.display_name}, {match.age}
                    </div>
                    <div className="person-meta">
                      <span>{match.city}</span>
                      {distance && <span className="distance-chip">{distance}</span>}
                    </div>
                  </div>
                </div>
                <div className="badge-row">
                  <LevelBadge
                    kind="iq"
                    level={match.iq_level}
                    verified={match.iq_verified}
                    meta={meta}
                  />
                  <LevelBadge
                    kind="eq"
                    level={match.eq_level}
                    verified={match.eq_verified}
                    meta={meta}
                  />
                </div>
                <div className="icebreaker">
                  <div className="shared-label">Ледокол</div>
                  <p>«{match.icebreaker}»</p>
                </div>
                <a
                  className="btn btn-primary btn-small"
                  href={match.telegram_link}
                  target="_blank"
                  rel="noreferrer"
                >
                  {match.username ? `Написать @${match.username}` : "Написать в Telegram"}
                </a>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

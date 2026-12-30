import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { PhotoImg } from "../photo";
import type { MatchCard, Meta, PersonCard } from "../types";
import { Avatar, LevelBadge, Loader, formatDistance } from "../ui";

interface Props {
  meta: Meta;
  onGoMatches: () => void;
}

export function Feed({ meta, onGoMatches }: Props) {
  const [items, setItems] = useState<PersonCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [match, setMatch] = useState<MatchCard | null>(null);

  const load = useCallback(async () => {
    setItems(null);
    setError(null);
    try {
      const res = await api.feed();
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить ленту");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: number, action: "like" | "pass") {
    if (busyId !== null) return;
    setBusyId(id);
    setError(null);
    try {
      const res = action === "like" ? await api.like(id) : await api.pass(id);
      setItems((prev) => (prev ? prev.filter((item) => item.id !== id) : prev));
      if (res.matched && res.match) {
        setMatch(res.match);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Что-то пошло не так");
    } finally {
      setBusyId(null);
    }
  }

  if (items === null && !error) {
    return (
      <div className="screen">
        <Loader label="Загружаем анкеты…" />
      </div>
    );
  }

  const card = items?.[0];

  return (
    <div className="screen">
      <div className="feed-header">
        <div>
          <div className="eyebrow">Твоя категория IQ × EQ</div>
          <h1 className="display page-title">Лента</h1>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void load()}
          aria-label="Обновить ленту"
        >
          ↻
        </button>
      </div>

      {error && <div className="error-note">{error}</div>}

      {card ? (
        <PersonCardView
          card={card}
          meta={meta}
          busy={busyId === card.id}
          onPass={() => void act(card.id, "pass")}
          onLike={() => void act(card.id, "like")}
        />
      ) : (
        <div className="card empty-state">
          <div className="eyebrow">Пока пусто</div>
          <h2 className="display">В твоей категории пока никого нового</h2>
          <p className="hint">
            Загляни позже — анкеты появляются по мере того, как люди заполняют профиль. Ленту
            можно обновить кнопкой ↻.
          </p>
        </div>
      )}

      {match && (
        <MatchModal
          match={match}
          meta={meta}
          onClose={() => setMatch(null)}
          onGoMatches={() => {
            setMatch(null);
            onGoMatches();
          }}
        />
      )}
    </div>
  );
}

function PersonCardView({
  card,
  meta,
  busy,
  onPass,
  onLike,
}: {
  card: PersonCard;
  meta: Meta;
  busy: boolean;
  onPass: () => void;
  onLike: () => void;
}) {
  const distance = formatDistance(card.distance_km);
  return (
    <article className="card person-card">
      {card.photo_url && (
        <div className="person-photo">
          <PhotoImg src={card.photo_url} alt={`Фото: ${card.display_name}`} loading="lazy" />
        </div>
      )}
      <div className="person-top">
        {!card.photo_url && <Avatar name={card.display_name} size={64} />}
        <div className="person-head">
          <div className="person-name display">
            {card.display_name}, {card.age}
          </div>
          <div className="person-meta">
            <span>{card.city}</span>
            {distance && <span className="distance-chip">{distance}</span>}
          </div>
        </div>
      </div>

      <div className="badge-row">
        <LevelBadge kind="iq" level={card.iq_level} verified={card.iq_verified} meta={meta} />
        <LevelBadge kind="eq" level={card.eq_level} verified={card.eq_verified} meta={meta} />
      </div>

      {card.bio && <p className="bio">{card.bio}</p>}

      {card.shared_goals.length > 0 && (
        <div className="shared-block">
          <div className="shared-label">Общие цели</div>
          <div className="chip-row">
            {card.shared_goals.map((goal) => (
              <span key={goal} className="chip chip-static chip-shared">
                {meta.goals[goal]}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="shared-block">
        <div className="shared-label">Интересы</div>
        <div className="chip-row">
          {card.interests.map((interest) => (
            <span
              key={interest}
              className={`chip chip-static ${
                card.shared_interests.includes(interest) ? "chip-shared" : ""
              }`}
            >
              {interest}
            </span>
          ))}
        </div>
      </div>

      <div className="actions">
        <button
          type="button"
          className="action-btn action-pass"
          disabled={busy}
          onClick={onPass}
          aria-label="Пропустить"
        >
          ✕
        </button>
        <button
          type="button"
          className="action-btn action-like"
          disabled={busy}
          onClick={onLike}
          aria-label="Нравится"
        >
          ♥
        </button>
      </div>
    </article>
  );
}

function MatchModal({
  match,
  meta,
  onClose,
  onGoMatches,
}: {
  match: MatchCard;
  meta: Meta;
  onClose: () => void;
  onGoMatches: () => void;
}) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Взаимная симпатия">
      <div className="modal card">
        <div className="match-heart" aria-hidden="true">
          ♥
        </div>
        <div className="eyebrow">Взаимная симпатия</div>
        <h2 className="display modal-title">
          {match.display_name}, {match.age}
        </h2>
        <div className="badge-row center">
          <LevelBadge kind="iq" level={match.iq_level} verified={match.iq_verified} meta={meta} />
          <LevelBadge kind="eq" level={match.eq_level} verified={match.eq_verified} meta={meta} />
        </div>
        <div className="icebreaker">
          <div className="shared-label">Ледокол для старта</div>
          <p>«{match.icebreaker}»</p>
        </div>
        <a
          className="btn btn-primary"
          href={match.telegram_link}
          target="_blank"
          rel="noreferrer"
        >
          {match.username ? `Написать @${match.username}` : "Написать в Telegram"}
        </a>
        <button type="button" className="btn btn-ghost" onClick={onGoMatches}>
          Все мэтчи
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Позже
        </button>
      </div>
    </div>
  );
}

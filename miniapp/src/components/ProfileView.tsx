import { useState } from "react";
import { PhotoImg } from "../photo";
import { shareUrl } from "../share";
import type { Meta, Profile } from "../types";
import { Avatar, LevelBadge } from "../ui";
import { FeedbackButton } from "./FeedbackButton";
import { AboutContent } from "./Intro";
import { LocationControl } from "./LocationControl";
import { PhotoUploader } from "./PhotoUploader";

interface Props {
  profile: Profile;
  meta: Meta;
  onEdit: (step: "about" | "levels") => void;
  onProfileChange: (profile: Profile) => void;
}

export function ProfileView({ profile, meta, onEdit, onProfileChange }: Props) {
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <div className="screen">
      <div className="feed-header">
        <div>
          <div className="eyebrow">Так тебя видят другие</div>
          <h1 className="display page-title">Профиль</h1>
        </div>
      </div>

      <div className="card">
        <PhotoUploader photos={profile.photos} onUpdated={onProfileChange} />
      </div>

      <div className="card profile-card">
        <div className="person-top">
          {profile.photos[0] ? (
            <PhotoImg
              className="avatar-photo"
              src={profile.photos[0].url}
              alt="Твоё фото"
            />
          ) : (
            <Avatar name={profile.display_name} size={64} />
          )}
          <div className="person-head">
            <div className="person-name display">
              {profile.display_name}
              {profile.age ? `, ${profile.age}` : ""}
            </div>
            <div className="person-meta">
              {profile.city && <span>{profile.city}</span>}
              {profile.username && <span>@{profile.username}</span>}
            </div>
          </div>
        </div>

        <div className="badge-row">
          {profile.iq_level !== null && (
            <LevelBadge
              kind="iq"
              level={profile.iq_level}
              verified={profile.iq_verified}
              meta={meta}
            />
          )}
          {profile.eq_level !== null && (
            <LevelBadge
              kind="eq"
              level={profile.eq_level}
              verified={profile.eq_verified}
              meta={meta}
            />
          )}
        </div>

        {profile.bio && <p className="bio">{profile.bio}</p>}

        <div className="shared-block">
          <div className="shared-label">Цели</div>
          <div className="chip-row">
            {profile.goals.map((goal) => (
              <span key={goal} className="chip chip-static">
                {meta.goals[goal]}
              </span>
            ))}
          </div>
        </div>

        <div className="shared-block">
          <div className="shared-label">Интересы</div>
          <div className="chip-row">
            {profile.interests.map((interest) => (
              <span key={interest} className="chip chip-static">
                {interest}
              </span>
            ))}
          </div>
        </div>
      </div>

      <LocationControl
        hasLocation={profile.has_location}
        hideDistance={profile.hide_distance}
        suggestedCity={profile.city}
        onUpdated={onProfileChange}
      />

      <div className="share-card">
        <div className="note-title">Проект полностью бесплатный</div>
        <p className="hint">
          Без подписок, рекламы и скрытых платежей. IQEQ создан, чтобы люди находили друг друга,
          а не чтобы зарабатывать на внимании. Бесплатный проект растёт только через людей:
          расскажи друзьям и знакомым — это главная помощь.
        </p>
        <a className="btn btn-primary btn-small" href={shareUrl()} target="_blank" rel="noreferrer">
          Поделиться с друзьями
        </a>
      </div>

      <div className="profile-actions">
        <button type="button" className="btn btn-secondary" onClick={() => onEdit("about")}>
          Редактировать анкету
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => onEdit("levels")}>
          IQ и EQ
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setAboutOpen(true)}>
          Что такое IQEQ
        </button>
        <FeedbackButton />
      </div>

      {aboutOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="О приложении IQEQ"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAboutOpen(false);
          }}
        >
          <div className="modal card city-modal about-modal">
            <div className="eyebrow">О приложении</div>
            <h2 className="display modal-title">IQ&amp;EQ</h2>
            <div className="about-scroll">
              <AboutContent />
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setAboutOpen(false)}>
              Понятно
            </button>
          </div>
        </div>
      )}

      <p className="fineprint">
        Точный адрес не хранится и никому не показывается. Видно только примерное расстояние,
        округлённое до километров, и только людям из твоей ленты и мэтчей.
      </p>
      <p className="fineprint">IQEQ · знакомства по уму и эмпатии</p>
    </div>
  );
}

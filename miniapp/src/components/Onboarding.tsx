import { useState } from "react";
import { api } from "../api";
import { asset } from "../asset";
import type { Gender, Goal, LookingFor, Meta, Profile, Quiz } from "../types";
import { ChipButton } from "../ui";
import { LocationControl } from "./LocationControl";
import { PhotoUploader } from "./PhotoUploader";
import { QuizRunner } from "./Quiz";

type Step = "about" | "interests" | "levels" | "quiz-iq" | "quiz-eq";

interface Props {
  profile: Profile | null;
  meta: Meta;
  quiz: Quiz;
  initialStep?: "about" | "levels";
  onDone: (profile: Profile) => void;
  onCancel?: () => void;
}

interface LevelBlockProps {
  kind: "iq" | "eq";
  title: string;
  icon: string;
  subtitle: string;
  questionCount: number;
  level: number | null;
  verified: boolean;
  meta: Meta;
  busy: boolean;
  onTest: () => void;
  onSelf: (level: number) => void;
}

function LevelBlock({
  kind,
  title,
  icon,
  subtitle,
  questionCount,
  level,
  verified,
  meta,
  busy,
  onTest,
  onSelf,
}: LevelBlockProps) {
  const labels = kind === "iq" ? meta.iq_levels : meta.eq_levels;
  const maxLevel = 3;
  return (
    <div className="card level-block">
      <div className="level-head">
        <span className="level-icon display" aria-hidden="true">
          {icon}
        </span>
        <div className="level-head-text">
          <div className="level-title display">
            {title} <span className="level-subtitle">{subtitle}</span>
          </div>
        </div>
        {level !== null ? (
          <span className={`badge badge-${kind}`}>
            {labels[String(level)]}
            {verified ? " ✓" : ""}
          </span>
        ) : (
          <span className="badge badge-empty">не выбран</span>
        )}
      </div>
      <button type="button" className="btn btn-secondary" onClick={onTest}>
        {level !== null ? "Перепройти тест" : "Пройти тест"} · {questionCount} вопросов
      </button>
      {verified ? (
        <div className="hint verified-note">✓ Уровень подтверждён тестом</div>
      ) : (
        <div className="self-levels">
          <div className="hint">Или укажи сам(а):</div>
          <div className="segmented">
            {Array.from({ length: maxLevel }, (_, i) => i + 1).map((value) => (
              <button
                key={value}
                type="button"
                className={`seg-btn ${level === value ? "active" : ""}`}
                disabled={busy}
                onClick={() => onSelf(value)}
              >
                {labels[String(value)]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Onboarding({
  profile,
  meta,
  quiz,
  initialStep = "about",
  onDone,
  onCancel,
}: Props) {
  const startAtLevels = initialStep === "levels" && Boolean(profile?.profile_complete);
  const [step, setStep] = useState<Step>(startAtLevels ? "levels" : "about");
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(profile);

  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [age, setAge] = useState(profile?.age ? String(profile.age) : "");
  const [city, setCity] = useState(profile?.city ?? "");
  const [gender, setGender] = useState<Gender | "">(profile?.gender ?? "");
  const [lookingFor, setLookingFor] = useState<LookingFor>(profile?.looking_for ?? "any");
  const [goals, setGoals] = useState<Goal[]>(profile?.goals ?? []);
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [bio, setBio] = useState(profile?.bio ?? "");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggleGoal(goal: Goal) {
    setError(null);
    setGoals((prev) => (prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]));
  }

  function toggleInterest(interest: string) {
    setError(null);
    if (interests.includes(interest)) {
      setInterests(interests.filter((item) => item !== interest));
    } else if (interests.length >= 8) {
      setError("Можно выбрать не больше 8 интересов");
    } else {
      setInterests([...interests, interest]);
    }
  }

  function goToInterests() {
    setError(null);
    const ageNumber = Number(age);
    if (displayName.trim().length < 2) {
      setError("Укажи имя (минимум 2 символа)");
      return;
    }
    if (!Number.isInteger(ageNumber) || ageNumber < 18 || ageNumber > 99) {
      setError("Возраст должен быть от 18 до 99 лет");
      return;
    }
    if (city.trim().length < 2) {
      setError("Укажи город");
      return;
    }
    if (!gender) {
      setError("Выбери, кто ты");
      return;
    }
    if (goals.length === 0) {
      setError("Выбери хотя бы одну цель знакомства");
      return;
    }
    setStep("interests");
  }

  async function saveAndOpenLevels() {
    if (interests.length < 3) {
      setError("Выбери хотя бы 3 интереса");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.saveProfile({
        display_name: displayName.trim(),
        age: Number(age),
        city: city.trim(),
        gender: gender as Gender,
        looking_for: lookingFor,
        goals,
        interests,
        bio: bio.trim(),
      });
      setCurrentProfile(res.profile);
      setStep("levels");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить профиль");
    } finally {
      setBusy(false);
    }
  }

  async function chooseLevel(kind: "iq" | "eq", level: number) {
    setBusy(true);
    setError(null);
    try {
      const res =
        kind === "iq"
          ? await api.setLevels({ iq_level: level })
          : await api.setLevels({ eq_level: level });
      setCurrentProfile(res.profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить уровень");
    } finally {
      setBusy(false);
    }
  }

  async function finishQuiz() {
    try {
      const res = await api.me();
      if (res.profile) {
        setCurrentProfile(res.profile);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось обновить профиль");
    }
    setStep("levels");
  }

  if (step === "quiz-iq" || step === "quiz-eq") {
    return (
      <QuizRunner
        kind={step === "quiz-iq" ? "iq" : "eq"}
        quiz={quiz}
        onCancel={() => setStep("levels")}
        onDone={() => void finishQuiz()}
      />
    );
  }

  if (step === "about") {
    return (
      <div className="screen">
        <div className="topbar">
          {onCancel ? (
            <button type="button" className="icon-btn" onClick={onCancel} aria-label="Закрыть">
              ✕
            </button>
          ) : (
            <div className="topbar-logo">
              <img src={asset("logo.svg")} alt="" className="logo-small" />
            </div>
          )}
          <div className="topbar-title">Анкета</div>
          <div className="step-counter">1 / 3</div>
        </div>
        <div className="progress">
          <div className="progress-fill" style={{ width: "33%" }} />
        </div>
        <h1 className="display screen-title">Расскажи о себе</h1>
        <p className="subtitle">
          Это увидят люди в твоей ленте. Чем честнее анкета, тем точнее подбор.
        </p>
        <div className="card form-card">
          <label className="field">
            <span>Имя</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={32}
              placeholder="Как тебя называть"
            />
          </label>
          <PhotoUploader
            photos={currentProfile?.photos ?? []}
            onUpdated={(p) => setCurrentProfile(p)}
          />
          <div className="field-row">
            <label className="field">
              <span>Возраст</span>
              <input
                value={age}
                onChange={(e) => setAge(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                maxLength={2}
                placeholder="18+"
              />
            </label>
            <label className="field">
              <span>Город</span>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                maxLength={60}
                placeholder="Москва"
              />
            </label>
          </div>
          <LocationControl
            compact
            hasLocation={currentProfile?.has_location ?? false}
            hideDistance={currentProfile?.hide_distance ?? false}
            suggestedCity={city.trim()}
            onUpdated={(p) => setCurrentProfile(p)}
          />
          <div className="field">
            <span>Кто ты</span>
            <div className="segmented">
              {(Object.keys(meta.genders) as Gender[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`seg-btn ${gender === value ? "active" : ""}`}
                  onClick={() => setGender(value)}
                >
                  {meta.genders[value]}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Кого хочешь видеть в ленте</span>
            <div className="segmented">
              {(Object.keys(meta.looking_for) as LookingFor[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`seg-btn ${lookingFor === value ? "active" : ""}`}
                  onClick={() => setLookingFor(value)}
                >
                  {meta.looking_for[value]}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>
              Цель знакомства <em>можно несколько</em>
            </span>
            <div className="chip-row">
              {(Object.keys(meta.goals) as Goal[]).map((goal) => (
                <ChipButton
                  key={goal}
                  active={goals.includes(goal)}
                  onClick={() => toggleGoal(goal)}
                >
                  {meta.goals[goal]}
                </ChipButton>
              ))}
            </div>
          </div>
          <label className="field">
            <span>
              О себе <em>необязательно</em>
            </span>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Пара слов о том, что тебе нравится и кого ищешь"
            />
          </label>
        </div>
        {error && <div className="error-note">{error}</div>}
        <button type="button" className="btn btn-primary" onClick={goToInterests}>
          Далее
        </button>
      </div>
    );
  }

  if (step === "interests") {
    return (
      <div className="screen">
        <div className="topbar">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setStep("about")}
            aria-label="Назад"
          >
            ←
          </button>
          <div className="topbar-title">Интересы</div>
          <div className="step-counter">2 / 3</div>
        </div>
        <div className="progress">
          <div className="progress-fill" style={{ width: "66%" }} />
        </div>
        <h1 className="display screen-title">Что тебе по душе?</h1>
        <p className="subtitle">
          Выбери от 3 до 8 интересов — по ним ищем пересечения. Выбрано:{" "}
          <b>{interests.length}</b>
        </p>
        <div className="card form-card">
          <div className="chip-row">
            {meta.interests.map((interest) => (
              <ChipButton
                key={interest}
                active={interests.includes(interest)}
                onClick={() => toggleInterest(interest)}
              >
                {interest}
              </ChipButton>
            ))}
          </div>
        </div>
        {error && <div className="error-note">{error}</div>}
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || interests.length < 3}
          onClick={() => void saveAndOpenLevels()}
        >
          {busy ? "Сохраняем…" : "Далее"}
        </button>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="topbar">
        <button
          type="button"
          className="icon-btn"
          onClick={() => setStep("interests")}
          aria-label="Назад"
        >
          ←
        </button>
        <div className="topbar-title">IQ и EQ</div>
        <div className="step-counter">3 / 3</div>
      </div>
      <div className="progress">
        <div className="progress-fill" style={{ width: "100%" }} />
      </div>
      <h1 className="display screen-title">Ум и эмпатия</h1>
      <p className="subtitle">
        Пройди короткий тест — уровень получит бейдж «проверено». Или укажи сам(а), если тест
        проходить не хочется.
      </p>
      <div className="level-list">
        <LevelBlock
          kind="iq"
          title="Уровень IQ"
          icon="IQ"
          subtitle="логика и закономерности"
          questionCount={quiz.iq.length}
          level={currentProfile?.iq_level ?? null}
          verified={currentProfile?.iq_verified ?? false}
          meta={meta}
          busy={busy}
          onTest={() => setStep("quiz-iq")}
          onSelf={(value) => void chooseLevel("iq", value)}
        />
        <LevelBlock
          kind="eq"
          title="Уровень EQ"
          icon="EQ"
          subtitle="эмпатия и эмоции"
          questionCount={quiz.eq.length}
          level={currentProfile?.eq_level ?? null}
          verified={currentProfile?.eq_verified ?? false}
          meta={meta}
          busy={busy}
          onTest={() => setStep("quiz-eq")}
          onSelf={(value) => void chooseLevel("eq", value)}
        />
      </div>
      {error && <div className="error-note">{error}</div>}
      <button
        type="button"
        className="btn btn-primary"
        disabled={!currentProfile?.profile_complete}
        onClick={() => currentProfile && onDone(currentProfile)}
      >
        Готово
      </button>
      {!currentProfile?.profile_complete && (
        <p className="fineprint">Чтобы продолжить, укажи IQ и EQ — тестом или вручную.</p>
      )}
      <p className="fineprint">
        Тесты короткие и игровые: это саморефлексия, а не клиническая диагностика.
      </p>
    </div>
  );
}

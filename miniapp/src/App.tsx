import { useEffect, useState } from "react";
import { api } from "./api";
import { asset } from "./asset";
import { Feed } from "./components/Feed";
import { IntroScreen } from "./components/Intro";
import { Matches } from "./components/Matches";
import { Onboarding } from "./components/Onboarding";
import { ProfileView } from "./components/ProfileView";
import { Loader } from "./ui";
import type { Meta, Profile, Quiz } from "./types";

type Tab = "feed" | "matches" | "profile";
type Mode = { kind: "app" } | { kind: "onboarding"; step: "about" | "levels" };

export default function App() {
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [tab, setTab] = useState<Tab>("feed");
  const [mode, setMode] = useState<Mode>({ kind: "app" });
  const [showIntro, setShowIntro] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [metaRes, meRes, quizRes] = await Promise.all([api.meta(), api.me(), api.quiz()]);
        if (cancelled) return;
        setMeta(metaRes);
        setQuiz(quizRes);
        const loaded = meRes.profile;
        setProfile(loaded);
        if (loaded && loaded.profile_complete) {
          setMode({ kind: "app" });
        } else {
          // Первый вход (анкета пустая) — сначала рассказываем, что это за приложение;
          // если анкета уже начата — сразу продолжаем заполнение.
          const isFresh =
            !loaded ||
            (loaded.age === null &&
              !loaded.city &&
              loaded.gender === null &&
              loaded.goals.length === 0 &&
              loaded.interests.length === 0 &&
              loaded.iq_level === null &&
              loaded.eq_level === null);
          setShowIntro(isFresh);
          setMode({ kind: "onboarding", step: "about" });
        }
      } catch (e) {
        if (!cancelled) {
          setFatal(e instanceof Error ? e.message : "Не удалось запустить приложение");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="app-loading">
        <img src={asset("logo.svg")} alt="IQEQ" className="logo-big" />
        <Loader label="Загружаем IQEQ…" />
      </div>
    );
  }

  if (fatal || !meta || !quiz) {
    return (
      <div className="app-loading">
        <img src={asset("logo.svg")} alt="IQEQ" className="logo-big" />
        <div className="card empty-state">
          <h2 className="display">Не получилось открыться</h2>
          <p className="hint">{fatal ?? "Попробуй закрыть и открыть приложение заново."}</p>
        </div>
      </div>
    );
  }

  if (showIntro) {
    return <IntroScreen onStart={() => setShowIntro(false)} />;
  }

  if (mode.kind === "onboarding" || !profile || !profile.profile_complete) {
    return (
      <Onboarding
        key={mode.kind === "onboarding" ? `onb-${mode.step}` : "onb-new"}
        profile={profile}
        meta={meta}
        quiz={quiz}
        initialStep={mode.kind === "onboarding" ? mode.step : "about"}
        onDone={(updated) => {
          setProfile(updated);
          setMode({ kind: "app" });
          setTab("feed");
        }}
        onCancel={
          profile?.profile_complete && mode.kind === "onboarding"
            ? () => setMode({ kind: "app" })
            : undefined
        }
      />
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <img src={asset("logo.svg")} alt="" className="logo-small" />
        <div className="wordmark display">
          IQ<span className="wordmark-amp">&amp;</span>EQ
        </div>
      </header>

      <main className="content">
        {tab === "feed" && <Feed meta={meta} onGoMatches={() => setTab("matches")} />}
        {tab === "matches" && <Matches meta={meta} />}
        {tab === "profile" && (
          <ProfileView
            profile={profile}
            meta={meta}
            onProfileChange={setProfile}
            onEdit={(step) => setMode({ kind: "onboarding", step })}
          />
        )}
      </main>

      <nav className="tabbar" aria-label="Разделы">
        <button
          type="button"
          className={`tab ${tab === "feed" ? "active" : ""}`}
          onClick={() => setTab("feed")}
        >
          Лента
        </button>
        <button
          type="button"
          className={`tab ${tab === "matches" ? "active" : ""}`}
          onClick={() => setTab("matches")}
        >
          Мэтчи
        </button>
        <button
          type="button"
          className={`tab ${tab === "profile" ? "active" : ""}`}
          onClick={() => setTab("profile")}
        >
          Профиль
        </button>
      </nav>
    </div>
  );
}

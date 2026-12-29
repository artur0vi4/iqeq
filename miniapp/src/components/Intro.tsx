import { shareUrl } from "../share";

export function AboutContent() {
  return (
    <div className="about-content">
      <section className="card intro-card">
        <div className="eyebrow">В чём смысл</div>
        <h2 className="display intro-card-title">Понимать с полуслова</h2>
        <p>
          IQEQ собирает людей в 9 категорий по уровню IQ и EQ. В твоей ленте — только те, кто в
          той же категории, с общими целями и интересами. Никаких случайных чатов и спама.
        </p>
      </section>

      <section className="card intro-card">
        <div className="eyebrow">Как это работает</div>
        <ol className="intro-steps">
          <li>
            <b>Анкета.</b> Цель знакомства, интересы, пара слов о себе.
          </li>
          <li>
            <b>IQ и EQ.</b> Короткий игровой тест или самооценка — уровень из теста получает бейдж
            «✓ проверено».
          </li>
          <li>
            <b>Лента.</b> Люди из твоей категории IQ × EQ с общими целями; сортировка по общим
            интересам и близости.
          </li>
          <li>
            <b>Симпатия.</b> Жмёшь «❤️» — при взаимности открываются контакт и вопрос-ледокол.
          </li>
        </ol>
      </section>

      <section className="card intro-card">
        <div className="eyebrow">Кому подходит</div>
        <h2 className="display intro-card-title">Тем, кто ищет своих</h2>
        <p>
          Для отношений, друзей и полезных знакомств. Для тех, кому важно, чтобы человек рядом
          совпадал по темпу мысли и умению чувствовать. Возраст — 18+.
        </p>
        <div className="chip-row">
          <span className="chip chip-static">Отношения</span>
          <span className="chip chip-static">Друзья и компании</span>
          <span className="chip chip-static">Нетворкинг</span>
        </div>
      </section>

      <div className="privacy-note">
        <div className="privacy-note-title">🔒 Приватность</div>
        <ul>
          <li>Точный адрес не хранится — только округлённые координаты (~1 км) и примерное расстояние.</li>
          <li>Расстояние можно полностью скрыть одной галочкой.</li>
          <li>Контакт (@username) открывается только после взаимной симпатии.</li>
        </ul>
      </div>

      <div className="free-note">
        <div className="privacy-note-title">💛 Проект полностью бесплатный</div>
        <p>
          Никаких подписок, платных функций и скрытых платежей. Единственная просьба — расскажи об
          IQEQ друзьям и подругам: чем нас больше, тем интереснее лента и выше шанс встретить
          «своего» человека.
        </p>
        <a
          className="btn btn-secondary btn-small"
          href={shareUrl()}
          target="_blank"
          rel="noreferrer"
        >
          💛 Поделиться IQEQ с друзьями
        </a>
      </div>
    </div>
  );
}

export function IntroScreen({ onStart }: { onStart: () => void }) {
  return (
    <div className="intro-screen">
      <div className="intro-hero">
        <img src="/logo.svg" alt="IQEQ" className="logo-big" />
        <div className="eyebrow">Telegram Mini App</div>
        <h1 className="display intro-title">Знакомства по уму и эмпатии</h1>
        <p className="subtitle">
          Здесь находят «своих»: людей, с которыми совпадает не только город, но и способ думать и
          чувствовать.
        </p>
      </div>

      <AboutContent />

      <button type="button" className="btn btn-primary" onClick={onStart}>
        Начать — займёт 2 минуты
      </button>
      <p className="fineprint">Анкета, тест IQ и EQ и первые анкеты в ленте.</p>
    </div>
  );
}

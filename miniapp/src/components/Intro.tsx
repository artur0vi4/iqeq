import { asset } from "../asset";
import { shareUrl } from "../share";

export function AboutContent() {
  return (
    <div className="about-content">
      <section className="intro-card">
        <div className="intro-num">01</div>
        <div className="eyebrow">В чём смысл</div>
        <h2 className="display intro-card-title">Понимать с полуслова</h2>
        <p>
          IQEQ собирает людей в 9 категорий по уровню IQ и EQ. В твоей ленте — только те, кто в
          той же категории, с общими целями и интересами. Никаких случайных чатов и спама.
        </p>
      </section>

      <section className="intro-card">
        <div className="intro-num">02</div>
        <div className="eyebrow">Как это работает</div>
        <ol className="intro-steps">
          <li>
            <b>Анкета.</b> Цель знакомства, интересы, пара слов о себе.
          </li>
          <li>
            <b>IQ и EQ.</b> Короткий игровой тест или самооценка — уровень из теста получает бейдж
            «проверено».
          </li>
          <li>
            <b>Лента.</b> Люди из твоей категории IQ × EQ с общими целями; сортировка по общим
            интересам и близости.
          </li>
          <li>
            <b>Симпатия.</b> Отмечаешь тех, кто нравится, — при взаимности открываются контакт и
            вопрос для старта.
          </li>
        </ol>
      </section>

      <section className="intro-card">
        <div className="intro-num">03</div>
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

      <div className="note-block note-privacy">
        <div className="note-title">Приватность</div>
        <ul>
          <li>Точный адрес не хранится — только округлённые координаты (~1 км) и примерное расстояние.</li>
          <li>Расстояние можно полностью скрыть одной галочкой.</li>
          <li>Контакт (@username) открывается только после взаимной симпатии.</li>
          <li>Фото (до трёх) видны только тем, кому видна твоя анкета; ссылки на них подписаны.</li>
        </ul>
      </div>

      <div className="note-block note-free">
        <div className="note-title">Проект полностью бесплатный</div>
        <p>
          Никаких подписок, платных функций и скрытых платежей — и это принципиально. IQEQ создан
          не для того, чтобы зарабатывать на знакомствах, а чтобы люди находили друг друга: по
          уму, эмпатии и общим интересам.
        </p>
        <p>
          Но бесплатному проекту без рекламы непросто: он растёт только силами самих людей. Если
          тебе откликается идея — расскажи об IQEQ друзьям и знакомым. Это займёт минуту, а для
          нас это главная помощь.
        </p>
        <a
          className="btn btn-secondary btn-small"
          href={shareUrl()}
          target="_blank"
          rel="noreferrer"
        >
          Поделиться IQEQ
        </a>
      </div>
    </div>
  );
}

export function IntroScreen({ onStart }: { onStart: () => void }) {
  return (
    <div className="intro-screen">
      <div className="intro-hero">
        <img src={asset("logo.svg")} alt="IQEQ" className="logo-big" />
        <div className="eyebrow">Telegram Mini App</div>
        <h1 className="display intro-title">Знакомства по уму и эмпатии</h1>
        <p className="subtitle">
          Здесь находят своих: людей, с которыми совпадает не только город, но и способ думать и
          чувствовать.
        </p>
      </div>

      <AboutContent />

      <button type="button" className="btn btn-primary" onClick={onStart}>
        Начать
      </button>
      <p className="fineprint">Анкета, тест IQ и EQ и первые анкеты в ленте — около двух минут.</p>
    </div>
  );
}

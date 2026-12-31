# IQEQ — знакомства по уму и эмпатии

Telegram Mini App + бот. Человек заполняет короткую анкету, проходит тест (или сам указывает
уровень) IQ и EQ, листает ленту людей из своей категории **IQ × EQ** с общими целями и
интересами, а при взаимной симпатии получает контакт и вопрос-ледокол.

Один бот и одно приложение вместо девяти чатов и пачки инвайт-ссылок.

**Открыть:** [@iqeqmarkbot](https://t.me/iqeqmarkbot?startapp) · **Сайт:** https://artur0vi4.github.io/iqeq/ · **Бесплатно, без рекламы и подписок, 18+**

## ⚠️ Безопасность старой версии — сделать до запуска

Старый `bot.py` лежал в публичном репозитории вместе с токеном бота и всеми ссылками-приглашениями.
Из-за этого в чаты мог зайти кто угодно (и, судя по рекламе, зашёл). Новая версия эти дыры закрывает,
но старые доступы нужно отозвать руками:

1. **Токен бота**: `@BotFather` → `/mybots` → бот → `API Token` → `Revoke current token`.
2. **В каждом из старых 9 чатов**: `Управление чатом` → `Администраторы` — убрать неизвестных
   людей и ботов; `Ссылки-приглашения` — отозвать все старые ссылки; удалить рекламу и
   заблокировать автора; включить `Подтверждение вступления` (заявки).
3. Старый репозиторий — в приват или в архив: токен и ссылки навсегда остались в его истории.
4. Новый `.env` и токен никуда не публиковать. В коде секретов нет.

## Что умеет

- **Онбординг**: имя, возраст (18+), город, пол, кого показывать в ленте, цели знакомства
  (отношения / друзья и компании / нетворкинг — можно несколько), 3–8 интересов, текст о себе.
- **IQ и EQ**:
  - короткий тест: 12 вопросов на логику и 8 сценарных вопросов на эмпатию (шкала Лайкерта);
  - или самооценка тремя кнопками;
  - уровень из теста получает бейдж «✓ проверено» и защищён от ручного изменения (можно только перепройти тест).
- **Лента**: только люди из той же клетки IQ × EQ, с пересечением целей и взаимным
  гендерным фильтром; сортировка по числу общих интересов, целей и близости.
- **Мэтчи**: взаимный лайк открывает @username (или `tg://user`) и детерминированный ледокол;
  бот присылает обоим уведомление в Telegram.
- **Расстояние**: можно поделиться геолокацией (Telegram `LocationManager` или браузерная
  геолокация). Показывается только примерное расстояние: `< 1 км`, до 10 км — с шагом 1 км,
  до 100 км — с шагом 5 км, дальше — с шагом 10 км.
- **Приватность геолокации**: координаты округляются до ~1 км (`round(lat, 2)`), точный адрес
  не хранится, координаты никогда не отдаются API — только `distance_km`. Геолокацию можно
  убрать в любой момент в профиле.

## Архитектура

```
Telegram (Mini App WebView) ──► FastAPI (iqeq_api) ──► SQLite / PostgreSQL (SQLAlchemy async)
        │  X-Telegram-Init-Data     │
        │  (подпись HMAC-SHA256)    ├──► Telegram Bot API (уведомления о мэтчах)
        ▼                           │
   React + Vite (miniapp/)         └──► статика Mini App (miniapp/dist)
        ▲
Telegram-бот (iqeq_bot, aiogram 3) ── /start → кнопка WebApp «Открыть IQEQ»
```

- Авторизация: Telegram WebApp `initData` проверяется по HMAC-SHA256 с токеном бота,
  проверяется `auth_date` (сутки). Пользователь идентифицируется по подписанным данным,
  а не по переданному id.
- Поток знакомства без состояния на сервере: все решения (`like`/`pass`) лежат в БД,
  взаимность вычисляется по встречным записям.
- Конфигурация — переменные окружения / `.env` (pydantic-settings).

## Структура репозитория

```
src/iqeq_api/          FastAPI: модели, схемы, авторизация, тесты IQ/EQ, гео, роуты
  quiz.py              вопросы и скоринг IQ/EQ
  geo.py               округление координат и расстояний (haversine)
  services.py          совместимость, лента, мэтчи, уведомления
  routes.py            /api/*
  main.py              create_app(): API + раздача miniapp/dist
src/iqeq_bot/          бот-точка входа (aiogram 3): /start, /help, кнопка Mini App
miniapp/               React 19 + TypeScript + Vite: UI Mini App
  public/logo.svg      марка IQ&EQ в палитре твоего логотипа
  src/components/      Onboarding, Quiz, Feed, Matches, ProfileView, LocationControl
tests/                 pytest: 24 теста (API, авторизация, матчинг, расстояние, бот)
```

## Быстрый старт

### 1. Бэкенд

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env
# заполнить BOT_TOKEN (новый токен от @BotFather)
```

### 2. Mini App

```powershell
cd miniapp
npm install
npm run build        # собирает miniapp/dist — его раздаёт iqeq-api
```

Для разработки: `npm run dev` (Vite на `http://127.0.0.1:5173`, проксирует `/api` на `:8000`).
Чтобы открыть без Telegram в обычном браузере, поставь `DEV_AUTH=true` в `.env` — тогда
Mini App в dev-режиме ходит с заголовком `X-Dev-User: 990001:Tester:test_user`.

### 3. Запуск

```powershell
# API + Mini App (порт 8000 или PORT)
.\.venv\Scripts\iqeq-api.exe

# Бот (long polling) — отдельный процесс
.\.venv\Scripts\iqeq-bot.exe
```

В Telegram: `@BotFather` → `/mybots` → бот → `Bot Settings` → `Menu Button` / `Configure Mini Apps` →
указать HTTPS-адрес, на котором развёрнут `iqeq-api` (он же `MINIAPP_URL` в `.env`).
Кнопка «Открыть IQEQ» в `/start` использует `MINIAPP_URL`.

### Тесты и линтер

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
```

## Переменные окружения (`.env`)

| Переменная | По умолчанию | Кому | Описание |
| --- | --- | --- | --- |
| `BOT_TOKEN` | — (обязательно) | api, bot | Токен от `@BotFather`; им же подписывается проверка `initData` |
| `LOG_LEVEL` | `INFO` | оба | `DEBUG` / `INFO` / `WARNING` / `ERROR` |
| `MINIAPP_URL` | — | bot, api | Публичный HTTPS-адрес Mini App; кнопка WebApp в боте и ссылка в уведомлениях |
| `DATABASE_URL` | `sqlite+aiosqlite:///./iqeq.db` | api | Строка подключения SQLAlchemy async (SQLite/PostgreSQL) |
| `MINIAPP_DIST` | `miniapp/dist` | api | Папка со собранным фронтендом |
| `NOTIFY_MATCHES` | `true` | api | Слать ли уведомления о мэтчах через бота |
| `DEV_AUTH` | `false` | api | Dev-обход авторизации (`X-Dev-User`). В проде держать `false` |
| `PORT` | `8000` | api | Порт HTTP-сервера |
| `WEBHOOK_URL`, `WEBHOOK_HOST`, `WEBHOOK_PORT`, `WEBHOOK_PATH`, `WEBHOOK_SECRET` | — | bot | Если `WEBHOOK_URL` задан — бот работает через вебхук, иначе long polling |

## API (кратко)

Все `/api/*`, кроме `/health` и `/meta`, требуют заголовок `X-Telegram-Init-Data` (или `Authorization: tma <initData>`).

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | `/api/health` | проверка живости |
| GET | `/api/meta` | каталоги: цели, интересы, подписи уровней |
| GET | `/api/me` | текущий профиль (создаётся при первом входе) |
| PUT | `/api/me` | сохранить анкету |
| PUT | `/api/me/levels` | самооценка IQ/EQ (если уровень не подтверждён тестом) |
| PUT / DELETE | `/api/me/location` | сохранить (с округлением) / удалить геолокацию |
| GET | `/api/quiz` | вопросы IQ/EQ без правильных ответов |
| POST | `/api/quiz/iq`, `/api/quiz/eq` | сдать тест, получить уровень и бейдж |
| GET | `/api/feed` | лента совместимых анкет с `distance_km` |
| POST | `/api/feed/{id}/like` | лайк; ответ говорит, случился ли мэтч |
| POST | `/api/feed/{id}/pass` | пропустить |
| GET | `/api/matches` | взаимные симпатии с контактом и ледоколом |

## Правила совместимости

1. Та же клетка IQ × EQ (уровни 1–3 по каждой оси) — ядро теории.
2. Есть хотя бы одна общая цель знакомства.
3. Взаимный гендерный фильтр: `looking_for` каждого включает пол другого (`any` подходит всем).
4. Профиль другого заполнен полностью, он ещё не оценивался тобой (нет `like`/`pass`).
5. Сортировка: общие интересы ↓, общие цели ↓, расстояние ↑, затем id.

## Дизайн

За основу взята твоя марка: круг, разделённый на оранжевую (`#FF7A1A`) и малиновую (`#FF2E8A`)
половины, кремовый фон (`#F6E9D7`), бордовые (`#7C1238`) буквы IQ & EQ с засечками.
В Mini App: `public/logo.svg`, заголовки шрифтом с засечками (Georgia), акценты градиентом
оранжевый → малиновый, кремовые/градиентные поверхности; тема подстраивается под тёмную/светлую
тему Telegram через CSS-переменные `--tg-theme-*`.

## Деплой

### Текущий прод: serverless, без своего сервера (бесплатно)

- **Mini App**: GitHub Pages — https://artur0vi4.github.io/iqeq/app/ (сборка в `docs/app/`).
- **API + вебхук бота**: Vercel Edge Function `vercel/api/iqeq.ts` — https://iqeq-api.vercel.app (`/api/*`,
  вебхук `/api/telegram/webhook`; rewrite в `vercel/vercel.json`). Данные — Supabase Postgres.
- Фото отдаются кусками по 15 КБ и загружаются кусками по 12 КБ (крупные ответы с зарубежных хостингов из РФ режутся).
- Env-переменные Vercel: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BOT_TOKEN`, `ADMIN_ID`, `MINIAPP_URL`.
- Деплой функции: `cd vercel; npx vercel deploy --prod --yes`. Сборка Mini App: `VITE_API_BASE=https://iqeq-api.vercel.app VITE_BASE=/iqeq/app/ npm run build` → `docs/app/`.
- Резерв: Netlify Function `netlify/functions/iqeq.ts`, Supabase Edge Function `supabase/functions/iqeq/index.ts`,
  локальный FastAPI + SQLite + polling-бот для разработки.

### Резерв: Render + Supabase

Один бесплатный Web Service на Render (Docker) раздаёт API + Mini App и принимает вебхук бота;
бесплатная Postgres — Supabase (Session pooler; Neon из РФ отдаёт Access Blocked).

1. **Supabase**: https://supabase.com/dashboard → New project (Free, Central EU) → **Connect** →
   **Session pooler** → скопировать строку подключения.
2. **Render**: https://dashboard.render.com → New + → **Blueprint** → выбрать репозиторий →
   Render прочитает `render.yaml` и спросит переменные:
   - `BOT_TOKEN` — токен от `@BotFather`;
   - `DATABASE_URL` — строка Session pooler из Supabase.
3. После деплоя Render сам подставит `RENDER_EXTERNAL_URL` (`https://<name>.onrender.com`):
   приложение установит вебхук `…/telegram/webhook`, выставит команды и будет слать кнопку WebApp
   в `/start` и в уведомлениях о мэтчах. Меню-кнопку бота можно поставить один раз через
   `setChatMenuButton` на тот же URL.

Нюансы бесплатного тарифа Render: сервис засыпает после 15 минут без HTTP-запросов, первое
сообщение/открытие может занять 30–60 секунд. Вебхук Telegram сам будит сервис. Supabase Free
ставит проект на паузу после 7 дней без активности — стоит периодически дёргать `/api/db-ping`
(например, GitHub Actions cron раз в 3 дня).

### Локально / VPS / Docker

- `iqeq-api` раздаёт API и Mini App на `$PORT`, `iqeq-bot` — отдельный процесс (long polling).
- **Docker**: `docker build -t iqeq-bot .` (multi-stage: node собирает `miniapp`, Python-образ
  ставит пакет и раздаёт статику). `docker run --env-file .env -p 8000:8000 iqeq-bot`.
- **Tuna / туннели**: бесплатная Tuna режет ответы больше ~20 КБ, поэтому в `vite.config.ts`
  Mini App собирается на Preact через compat-алиасы и `preserveModules` — каждый JS-файл
  получается меньше 14 КБ. Для полноценного хостинга это не обязательно, но позволяет
  тестировать приложение через бесплатный туннель с ПК.
- SQLite подходит для старта; при росте — PostgreSQL (`DATABASE_URL`), миграции стоит добавить
  через Alembic.

## Дальше можно добавить

- Фото в анкете (загрузка + модерация) и жалобы/блокировки.
- Комьюнити-хаб вместо старых 9 чатов: одна супергруппа-форум с темами по клеткам IQ × EQ,
  вход по заявке с проверкой через бота.
- Ежедневные лимиты ленты, бусты и Telegram Stars, «кто меня лайкнул», симпатии без анкеты.
- Alembic-миграции, PostgreSQL, Redis для кэша ленты, метрики.

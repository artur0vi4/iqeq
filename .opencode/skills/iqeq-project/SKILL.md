---
name: iqeq-project
description: "IQEQ (знакомства по IQ и EQ) — Telegram Mini App + бот + FastAPI. Загружай перед любой задачей по проекту: архитектура, дизайн-система, деплой через CloudPub, тесты, известные грабли (telegram.org SDK, туннели, Supabase, Render)."
---

# IQEQ — проект: знакомства по уму и эмпатии

Telegram Mini App + бот: анкета, тест IQ/EQ (12 + 8 вопросов) или самооценка, лента людей из той же
категории IQ × EQ с общими целями и взаимным гендерным фильтром, взаимные симпатии (контакт + ледокол),
расстояние по геолокации / городу / адресу с режимом анонимности, обратная связь автору.
Проект полностью бесплатный — в боте и приложении есть кнопка «Поделиться».

## Структура

- `src/iqeq_api/` — FastAPI: `main.py` (create_app, статика Mini App, cache-middleware, Telegram webhook),
  `routes.py` (`/api/*`), `schemas.py`, `db.py` (SQLAlchemy 2 async; SQLite локально / psycopg+Supabase),
  `services.py` (совместимость, лента, мэтчи, уведомления), `geocode.py` (Nominatim), `quiz.py`, `geo.py`, `auth.py`.
- `src/iqeq_bot/` — aiogram 3: `handlers.py` (фото-баннер + разделы `about:*`), `texts.py`, `keyboards.py`,
  `assets/welcome.png` (квадратный баннер 1080×1080).
- `miniapp/` — Preact (через compat-алиасы в `vite.config.ts`) + TypeScript + Vite, один бандл (~65 КБ).
  `src/telegram.ts` — своя инициализация Telegram из hash URL (НЕ зависит от telegram.org SDK!).
- `tests/` — pytest (API, бот, гео, квиз, вебхук-хелперы); сейчас ~40 тестов.
- `.tools/` — НЕ в git: `clo.exe` (CloudPub), пароли/URL, PID-файлы, логи запущенных процессов.

## Команды

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check src tests
cd miniapp; npm run build            # dist/ — его раздаёт iqeq-api; без сборки изменения не попадут в прод
.\.venv\Scripts\iqeq-api.exe         # из корня проекта (читает .env)
.\.venv\Scripts\iqeq-bot.exe         # long polling, отдельный процесс
```

## Текущий прод: serverless (ПК НЕ нужен, бесплатно)

- **Mini App (статика)**: GitHub Pages — **https://artur0vi4.github.io/iqeq/app/** (исходник в `docs/app/`,
  лендинг в `docs/index.html`, репозиторий `artur0vi4/iqeq` публичный).
- **API + вебхук бота**: Vercel Edge Function — **https://iqeq-api.vercel.app** (`vercel/api/iqeq.ts`,
  rewrite в `vercel/vercel.json`: `/api/:path*` → `/api/iqeq`). Клиент ходит на `${API_BASE}/api/...`
  (`VITE_API_BASE=https://iqeq-api.vercel.app`), вебхук — `https://iqeq-api.vercel.app/api/telegram/webhook`
  (secret_token = sha256(BOT_TOKEN)[:48]).
  Проект Vercel `iqeq-api` (команда `iqeq`, id в `.tools/vercel_project.json`); CLI залогинен
  (`npx vercel@latest deploy --prod --yes` из папки `vercel/`; токен в `%APPDATA%\com.vercel.cli\Data\auth.json`).
  Env-переменные проекта (production/preview/development): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `BOT_TOKEN`, `ADMIN_ID=255372620`, `MINIAPP_URL`.
- **Почему Vercel**: из РФ `*.supabase.co` и `*.netlify.app` режут/тормозят ответы и запросы крупнее ~20 КБ,
  а `*.vercel.app` с сети пользователя летает (проверено: 15 КБ кусок фото за 0.3с, /api/me ~0.6с).
  Netlify (`netlify/functions/iqeq.ts`, `iqeq-api.netlify.app`) и Supabase Edge (`supabase/functions/iqeq/index.ts`)
  — резервные копии той же логики; при правках логики синхронизируй `vercel/api/iqeq.ts` с netlify-версией.
- **База**: Supabase Postgres (ref `alaqkjslybcwxkiovycs`, eu-west-1), таблицы `users/decisions/photos/feedback/
  photo_chunks/debug_log` (RLS включён, доступ только через service_role). Функция ходит в PostgREST мини-клиентом
  `dbClient()` (без npm-зависимостей). Ключи — `.tools/sbkey_*.txt`, PAT Supabase — `.tools/supabase_pat.txt`,
  SQL — через Management API `https://api.supabase.com/v1/projects/<ref>/database/query`.
- **Фото**: в `photos.data_b64` (base64), подписанная ссылка `/api/photos/{id}?s=hmac(...)[:24]`. Из-за DPI:
  выдача кусками по 15 КБ (`?offset=&limit=15000`, заголовок `x-photo-size`), клиент (`miniapp/src/photo.tsx`)
  склеивает в Blob, проверяет длину кусков и повторяет при обрыве; загрузка — кусками по 12 КБ base64
  (`POST /api/me/photos/chunk` → `/api/me/photos/finalize`, таблица `photo_chunks`); `fetchWithRetry` в
  `miniapp/src/api.ts` (таймаут 15с, 3 попытки). JSON-ответы держим небольшими.
- **Telegram**: бот `@iqeqmarkbot`, вебхук на Vercel, меню-кнопка = Pages app URL. Локальный `iqeq-bot.exe` (polling)
  и `iqeq-api.exe`/CloudPub остановлены — polling при активном вебхуке даёт 409 Conflict.
  Имя бота в Telegram: «IQ&EQ — знакомства по IQ и EQ» (было «бот»), краткое описание и описание — через Bot API.
- **Аналитика и уведомления админу (`ADMIN_ID=255372620`)**:
  - при регистрации нового пользователя (`ensureUser` → `notifyAdminNewUser`) в личку админу сразу уходит
    «🆕 Новый пользователь в IQEQ» (имя, @username, id, город/возраст, всего пользователей);
  - скрытая команда **`/stats`** в боте (только для chat id == `ADMIN_ID`) присылает сводку;
  - **ежедневная сводка**: GitHub Actions `.github/workflows/stats-digest.yml` (09:00 UTC = 12:00 МСК)
    дёргает `GET https://iqeq-api.vercel.app/api/cron/stats?key=<STATS_KEY>`; ключ = `sha256("iqeq-stats:"+BOT_TOKEN)[:32]`
    (лежит в `.tools/stats_key.txt`, в GitHub repo secret `STATS_KEY`). Эндпоинт также принимает
    `Authorization: Bearer CRON_SECRET` (если задать env). Ручной запуск: тот же URL с ключом или `gh workflow run stats-digest.yml`.
  - метрики (`buildStats`): всего/новые за сегодня/вчера/7 дней, активные (по `users.last_seen_at`, обновляется
    при авторизации не чаще раза в 30 мин), заполненные анкеты, фото, симпатии, взаимные мэтчи, отзывы,
    топ городов, пол, цели, матрица IQ×EQ, новые пользователи за сегодня, последние отзывы.
  - при правках функции синхронизируй `netlify/functions/iqeq.ts` → `python scripts/build_vercel_fn.py` → деплой Vercel.
- Отладка: таблица `debug_log` (client-log с устройств, сообщения боту, ошибки авторизации).

### Деплой изменений

```powershell
# 1) Функция Vercel (из корня; код в vercel/api/iqeq.ts)
cd vercel; npx --yes vercel@latest deploy --prod --yes; cd ..

# 2) Mini App на GitHub Pages
cd miniapp
$env:VITE_API_BASE='https://iqeq-api.vercel.app'
$env:VITE_BASE='/iqeq/app/'
npm run build
cd ..; Remove-Item docs\app -Recurse -Force -EA SilentlyContinue; Copy-Item miniapp\dist docs\app -Recurse -Force
git add -A; git commit -m "..."; git push   # GitHub Pages пересоберёт за 1–2 мин
cd miniapp; Remove-Item Env:VITE_API_BASE, Env:VITE_BASE; npm run build   # вернуть дефолтный dist для локального FastAPI
```

Локальный FastAPI (`src/iqeq_api`, SQLite `iqeq.db`, `.env`) остался как dev/fallback: `iqeq-api.exe` + `iqeq-bot.exe`,
сборка без VITE-переменных (API_BASE пуст → запросы на тот же домен, фото грузятся обычным multipart). Данные из
SQLite мигрированы в Supabase.

- Бот `@iqeqmarkbot`, id `8525835073`, автор `255372620` (`ADMIN_ID`). Токен только в `.env` (gitignored).
- Старый репо `iqeqmarkbot` — приватный. `gh` CLI залогинен: `.tools\gh\bin\gh.exe`.
- Пользователь не любит ручные шаги: делай сам через CLI/Management API/встроенный браузер; для капч, кодов из
  почты и его Telegram-аккаунта — короткие шаги. После изменений озвучивай ответ через `speak.ps1`.

## Грабли (проверено на практике)

1. **telegram.org SDK недоступен с мобильных сетей РФ** → на Android `window.Telegram.WebApp` не появляется.
   Решение: `miniapp/src/telegram.ts` парсит `#tgWebAppData=...&tgWebAppThemeParams=...&tgWebAppPlatform=...`
   из hash/query, применяет CSS-переменные `--tg-theme-*`, шлёт `web_app_ready`/`web_app_expand` через
   `TelegramWebviewProxy`. SDK грузится в фоне и не блокирует рендер. **Не возвращай блокирующий `<script>`
   из telegram.org в `index.html`** (LocationManager остаётся доступен, если SDK всё же загрузился; иначе
   работает `navigator.geolocation` + ручной выбор города/адреса).
2. `index.html` отдаётся с `Cache-Control: no-cache`, ассеты — `immutable` (иначе Telegram WebView залипает
   на старой версии; после выкладки проси пользователя полностью закрыть и заново открыть Mini App).
3. Бесплатные туннели **Tuna и Serveo режут ответы > ~20 КБ** (JS-бандл виснет на ~21 КБ). CloudPub — работает.
   Не трать время на Tuna/Serveo.
4. **Render с сети пользователя заблокирован по IP** (dashboard/api/onrender — таймауты даже с DPI-обходом);
   **Neon отдаёт Access Blocked**. Supabase-проект `iqeq` создан (Free, Europe), строка Session pooler —
   в `.tools\supabase_url.txt`; но с ПК Postgres-порт рвёт соединения, поэтому прод пока на SQLite+CloudPub.
   На случай переезда: `render.yaml`, `Dockerfile`, `BOT_WEBHOOK=true`, `RENDER_EXTERNAL_URL`, драйвер
   **psycopg** (`normalize_database_url` приводит `postgres(ql)://` → `postgresql+psycopg://`; asyncpg с
   Supavisor pooler не дружит). `init_db` делает простые ALTER-миграции (см. `_migrate_columns`).
5. Геолокация в Telegram Desktop не работает (нет GPS) → в `LocationControl` три способа: геолокация,
   выбор города из `cities.ts`, поиск адреса через Nominatim (`/api/geo/search`). Адрес не хранится —
   только округлённые координаты (`round(…, 2)`), расстояние округляется по `geo.rounded_distance_km`.
   Галочка «Скрывать расстояние» (`hide_distance`) скрывает расстояние взаимно для всех.

## Дизайн-система (держим «серьёзный редакционный» стиль)

Бренд: оранжевый `#FF7A1A`, малиновый `#FF2E8A`, кремовый `#F6E9D7`, бордо `#7C1238` (основной акцент).
Тема адаптируется под Telegram через `--tg-theme-*` (тёмная по умолчанию, светлая поддерживается).

Правила (см. `miniapp/src/styles.css`):
- Заголовки — Georgia (`--font-display`), тело — системный sans; eyebrow — 11px uppercase, tracking .13em.
- Primary-кнопки — сплошной бордо `#7C1238` с кремовым текстом; secondary — прозрачные с тонкой рамкой.
  Градиент только для: логотипа, аватаров, тонкой полосы сверху карточки анкеты, прогресса, цифры результата.
- Карточки 18px radius, без «конфетных» теней; чипы 9px radius; бейджи — квадратные теги с тонкой рамкой.
- Табы внизу — только текст (uppercase 11.5px), без эмодзи; в UI-кнопках и подписях эмодзи не используем.
- Интро для новых пользователей — редакционная верстка с номерами `01/02/03`, разделительные линии,
  блоки-заметки с левой цветной линией (`note-block`, `note-privacy`, `note-free`).
- Иконки уровней — квадрат с серифным «IQ»/«EQ»; лайк — бордовый круг с «♥»; сердце мэтча — «♥» в кружке.
- Доступность: `:focus-visible` контур, `prefers-reduced-motion`, тач-цели ≥42–50px.
- Приветственный баннер бота: квадратный 1080×1080, кремовый фон, тонкая рамка, круглый логотип,
  серифный заголовок, сдержанные подписи, внизу «БЕСПЛАТНО · @iqeqmarkbot». Лежит в
  `src/iqeq_bot/assets/welcome.png`.

## Бот

- `/start` и `/help` — фото-баннер + caption (HTML, лимит 1024 символа! `MAIN_CAPTION` 781) и inline-меню:
  «Открыть IQEQ» (web_app, если задан `MINIAPP_URL`), «Поделиться с друзьями» (`t.me/share/url`),
  callback-кнопки `about:how|who|why|privacy|free` (редактируют caption/текст).
- `/start` без `MINIAPP_URL` показывает подсказку про `MINIAPP_URL` (тесты это проверяют).
- Профиль бота (описание) обновляется через Bot API `setMyShortDescription` / `setMyDescription`.
- `NOTIFY_MATCHES=true` — API шлёт уведомления о взаимной симпатии; `admin_id` — уведомления о feedback.

## API (основное)

`/api/me` (GET/PUT), `/api/me/levels`, `/api/me/location` (PUT/DELETE), `/api/me/privacy` (PUT hide_distance),
`/api/quiz` + `/api/quiz/iq|eq`, `/api/feed`, `/api/feed/{id}/like|pass`, `/api/matches`,
`/api/geo/search?q=`, `/api/feedback` (category: idea|bug|review|other; сводка автору — `feedback_digest.py`,
фон раз в `FEEDBACK_DIGEST_HOURS` и вручную `scripts/feedback_digest.py`), `/api/me/photos` (POST multipart, до 3 фото,
JPEG/PNG/WebP до 5 МБ; DELETE `/api/me/photos/{id}`), `GET /api/photos/{id}?s=<подпись>` (без initData — подписанная
ссылка, секрет из токена бота), `/api/meta`, `/api/health`, `/api/db-ping`, `/api/client-log`;
`POST /telegram/webhook` (если включён `BOT_WEBHOOK`). Авторизация — `X-Telegram-Init-Data` (HMAC-SHA256,
`auth.py`). В dev-режиме (`DEV_AUTH=true` + `import.meta.env.DEV`) фронт шлёт `X-Dev-User: id:Имя:username`.
Фото хранятся в `uploads/` (gitignored), клиент сжимает через canvas (`miniapp/src/image.ts`) до 900px JPEG.

## После изменений

1. `pytest -q` и `ruff check src tests` — зелёные.
2. `cd miniapp && npm run build` — фронт пересобран (иначе прод не изменится!).
3. Перезапусти изменённые процессы (`api`, `bot`; `clo` только если упал) и проверь `https://<tunnel>/api/health`.
4. Закоммить и запушь в `origin main` (приватный репо `artur0vi4/iqeq`), обнови этот скилл, если что-то поменялось.
5. Пользователю — коротко: что сделано, что переоткрыть/нажать, и озвучь ответ через `speak.ps1`.

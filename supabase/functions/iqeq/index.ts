// IQEQ backend для Supabase Edge Functions (Deno).
// Один обработчик: REST API для Mini App + вебхук Telegram-бота.
// Авторизация Mini App — проверка Telegram WebApp initData (HMAC-SHA256).
// Данные — Supabase Postgres (PostgREST через supabase-js, service_role).

import { createClient } from "npm:@supabase/supabase-js@2";
import { WELCOME_B64 } from "./welcome.ts";

declare const Deno: any;

const BOT_TOKEN = Deno.env.get("BOT_TOKEN") ?? "";
const ADMIN_ID = Number(Deno.env.get("ADMIN_ID") ?? 0) || null;
const MINIAPP_URL = (Deno.env.get("MINIAPP_URL") ?? "").replace(/\/+$/, "");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const TG_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const BOT_LINK = "https://t.me/iqeqmarkbot";
const SHARE_TEXT = "IQ&EQ — знакомства по уму и эмпатии. Бесплатно, без подписок и рекламы. Попробуй 👇";
const SHARE_URL = `https://t.me/share/url?url=${encodeURIComponent(BOT_LINK)}&text=${encodeURIComponent(SHARE_TEXT)}`;
const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-telegram-init-data, authorization, x-dev-user",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

// ======================= утилиты =======================

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}

function err(status: number, detail: string): Response {
  return json({ detail }, status);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function encodeBase64(bytes: Uint8Array): string {
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(key: Uint8Array, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  return new Uint8Array(sig);
}

async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(message));
  return toHex(new Uint8Array(digest));
}

async function photoSecret(): Promise<string> {
  return sha256Hex(`iqeq-photos:${BOT_TOKEN}`);
}

async function photoSignature(photoId: number): Promise<string> {
  const secret = await photoSecret();
  const sig = await hmacSha256(encoder.encode(secret), String(photoId));
  return toHex(sig).slice(0, 24);
}

function apiBase(req: Request): string {
  const u = new URL(req.url);
  const marker = "/iqeq";
  const idx = u.pathname.indexOf(marker);
  const prefix = idx >= 0 ? u.pathname.slice(0, idx + marker.length) : "/.netlify/functions/iqeq";
  const isLocal = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  const origin = u.protocol === "http:" && !isLocal ? `https://${u.host}` : u.origin;
  return `${origin}${prefix}`;
}

async function photoUrl(req: Request, photoId: number): Promise<string> {
  return `${apiBase(req)}/api/photos/${photoId}?s=${await photoSignature(photoId)}`;
}

// ======================= авторизация Telegram =======================

interface TgUser {
  id: number;
  username: string | null;
  first_name: string;
}

class AuthError extends Error {}

async function validateInitData(initData: string): Promise<TgUser> {
  if (!initData) throw new AuthError("пустые данные авторизации");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) throw new AuthError("нет подписи");
  const pairs: [string, string][] = [];
  for (const [key, value] of params.entries()) {
    if (key !== "hash") pairs.push([key, value]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmacSha256(encoder.encode("WebAppData"), BOT_TOKEN);
  const computed = toHex(await hmacSha256(secret, dataCheckString));
  if (computed !== hash) throw new AuthError("подпись не совпадает");

  const authDate = Number(params.get("auth_date") ?? "0");
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) {
    throw new AuthError("данные авторизации устарели");
  }
  const rawUser = params.get("user");
  if (!rawUser) throw new AuthError("нет данных пользователя");
  let payload: any;
  try {
    payload = JSON.parse(rawUser);
  } catch {
    throw new AuthError("битые данные пользователя");
  }
  const userId = Number(payload?.id);
  if (!Number.isFinite(userId) || userId <= 0) throw new AuthError("в данных пользователя нет id");
  return {
    id: userId,
    username: typeof payload.username === "string" ? payload.username : null,
    first_name: String(payload.first_name || "Гость"),
  };
}

async function authUser(req: Request): Promise<TgUser | null> {
  let initData = req.headers.get("x-telegram-init-data") ?? "";
  if (!initData) {
    const auth = req.headers.get("authorization") ?? "";
    if (auth.toLowerCase().startsWith("tma ")) initData = auth.slice(4).trim();
  }
  if (!initData) return null;
  try {
    return await validateInitData(initData);
  } catch (e) {
    if (e instanceof AuthError) {
      await logDebug(
        `auth failed: ${e.message} | len=${initData.length} | init=${initData.slice(0, 200)} | ua=${(req.headers.get("user-agent") ?? "").slice(0, 120)}`,
      );
      return null;
    }
    throw e;
  }
}

// ======================= каталоги и тесты =======================

const GOALS: Record<string, string> = {
  romance: "Отношения",
  friends: "Друзья и компании",
  networking: "Нетворкинг",
};
const INTERESTS: string[] = [
  "Кино и сериалы",
  "Книги",
  "Музыка",
  "Игры",
  "Спорт и зал",
  "Путешествия",
  "IT и технологии",
  "Искусство и дизайн",
  "Наука",
  "Психология и саморазвитие",
  "Кулинария",
  "Фотография",
  "Бизнес и стартапы",
  "Настолки",
  "Природа и походы",
];
const GENDERS: Record<string, string> = { male: "Парень", female: "Девушка" };
const LOOKING_FOR: Record<string, string> = { male: "Парней", female: "Девушек", any: "Всех" };
const IQ_LEVEL_LABELS: Record<number, string> = { 1: "70–105", 2: "106–120", 3: "121+" };
const EQ_LEVEL_LABELS: Record<number, string> = { 1: "Низкий", 2: "Средний", 3: "Высокий" };
const ICE_BREAKERS: string[] = [
  "Какой последний фильм или сериал тебя реально зацепил?",
  "Чем ты сейчас по-настоящему увлечён?",
  "Какая книга или игра изменила твой взгляд на что-то?",
  "Куда бы ты поехал завтра, если бы мог?",
  "О чём ты можешь говорить часами?",
  "Какой самый неожиданный факт ты узнал за последний месяц?",
  "Что тебе помогает перезагрузиться после тяжёлой недели?",
  "Какой навык ты мечтаешь освоить в этом году?",
];
const CATEGORY_LABELS: Record<string, string> = {
  idea: "Идея",
  bug: "Проблема",
  review: "Отзыв",
  other: "Другое",
};

const IQ_QUESTIONS = [
  { id: 1, text: "Продолжи ряд: 2, 4, 8, 16, …", options: ["24", "32", "64", "20"], correct: 1 },
  { id: 2, text: "Продолжи ряд: 1, 1, 2, 3, 5, 8, …", options: ["11", "12", "13", "15"], correct: 2 },
  { id: 3, text: "Что лишнее?", options: ["Квадрат", "Круг", "Треугольник", "Куб"], correct: 3 },
  { id: 4, text: "Птица — гнездо, пчела — ?", options: ["Мёд", "Улей", "Цветок", "Жало"], correct: 1 },
  {
    id: 5,
    text: "Все коты — животные, а некоторые животные — пушистые. Что точно верно?",
    options: ["Все коты пушистые", "Некоторые пушистые — животные", "Ни один кот не пушистый", "Все пушистые — коты"],
    correct: 1,
  },
  { id: 6, text: "Продолжи ряд: 3, 7, 15, 31, …", options: ["47", "55", "63", "62"], correct: 2 },
  { id: 7, text: "Продолжи: А, В, Д, Ё, …", options: ["Е", "Ж", "З", "И"], correct: 1 },
  { id: 8, text: "В комнате горело 5 свечей, 2 погасли. Сколько свечей осталось?", options: ["3", "5", "2", "0"], correct: 1 },
  { id: 9, text: "Продолжи ряд: 2, 6, 12, 20, 30, …", options: ["36", "40", "42", "44"], correct: 2 },
  { id: 10, text: "Часы показывают ровно 3:00. Какой угол между стрелками?", options: ["45°", "60°", "90°", "120°"], correct: 2 },
  {
    id: 11,
    text: "Улитка ползёт по столбу высотой 10 м: днём поднимается на 3 м, ночью сползает на 2 м. За сколько дней доберётся до верха?",
    options: ["8", "9", "10", "7"],
    correct: 0,
  },
  { id: 12, text: "Продолжи ряд: 3, 4, 6, 9, 13, …", options: ["17", "18", "19", "16"], correct: 1 },
];

const EQ_QUESTIONS = [
  { id: 1, text: "Я замечаю, что чувствуют другие, даже если они не говорят об этом.", reverse: false },
  { id: 2, text: "В споре мне важнее доказать правоту, чем понять собеседника.", reverse: true },
  { id: 3, text: "Если друг расстроен, я обычно понимаю, что ему нужно: поддержать или оставить в покое.", reverse: false },
  { id: 4, text: "Я легко выхожу из себя, когда что-то идёт не по-моему.", reverse: true },
  { id: 5, text: "В напряжённой ситуации я сохраняю спокойствие и могу трезво думать.", reverse: false },
  { id: 6, text: "Мне трудно распознать, когда человеку плохо, если он прямо не сказал.", reverse: true },
  { id: 7, text: "Я могу спокойно сказать «нет», не чувствуя вины.", reverse: false },
  { id: 8, text: "Критику я воспринимаю как личное оскорбление.", reverse: true },
];
const EQ_SCALE = ["Совсем не про меня", "Скорее не про меня", "Иногда так", "Скорее про меня", "Точно про меня"];

function iqLevelFor(score: number, total: number): number {
  const ratio = total ? score / total : 0;
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}
function eqLevelFor(score: number, totalQuestions = EQ_QUESTIONS.length): number {
  const ratio = (score - totalQuestions) / (4 * totalQuestions);
  if (ratio >= 0.7) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}

// ======================= тексты бота =======================

const MAIN_CAPTION =
  "<b>IQ&amp;EQ — знакомства по уму и эмпатии</b>\n\n" +
  "Здесь находят своих: людей, с которыми совпадает не только город, но и способ думать и чувствовать.\n\n" +
  "<b>Как это работает</b>\n" +
  "1. Короткая анкета: цель знакомства, интересы, пара слов о себе.\n" +
  "2. Тест IQ и EQ — или уровни на выбор.\n" +
  "3. Лента людей из твоей категории IQ × EQ с общими целями и интересами.\n" +
  "4. Взаимная симпатия открывает контакт и вопрос для старта. Иначе — никто ничего не узнает.\n\n" +
  "Расстояние — по желанию: покажем примерное до километров или скроем совсем. Точный адрес не хранится и никому не виден.\n\n" +
  "Проект полностью бесплатный, без подписок и рекламы. Он растёт только через людей — расскажи о нём друзьям и знакомым.\n" +
  "Тестируй и пиши отзывы и пожелания: в приложении «Профиль» → «Предложить идею». Автор читает всё и учитывает в обновлениях.";

const HELP_TEXT =
  "<b>IQ&amp;EQ — как всё устроено</b>\n\n" +
  "1. Анкета: имя, возраст, город, пол, кого показывать в ленте, цели (отношения, друзья, нетворкинг — можно несколько), интересы и пара слов о себе.\n" +
  "2. IQ и EQ: короткий игровой тест (12 вопросов на логику и 8 на эмпатию) или самооценка. Уровень из теста получает отметку «проверено».\n" +
  "3. Лента: только люди из той же категории IQ × EQ, с общими целями и взаимным гендерным фильтром. Сортировка — по общим интересам и близости.\n" +
  "4. Симпатия: отмечаешь тех, кто нравится. Если человек ответил взаимностью — открывается контакт и вопрос-ледокол для старта. Иначе никто ничего не узнает.\n" +
  "5. Расстояние: по геолокации, по выбранному городу или по введённому адресу. Показываем только примерное расстояние, анонимность включается одним переключателем.\n\n" +
  "Команды: /start — открыть приложение, /help — эта справка.";

const ABOUT_TEXTS: Record<string, string> = {
  how:
    "<b>Как это работает</b>\n\n" +
    "1. Заполняешь анкету: цель знакомства, интересы, пара слов о себе.\n" +
    "2. Проходишь короткий тест IQ и EQ — или указываешь уровни сам(а).\n" +
    "3. Смотришь ленту людей из своей категории IQ × EQ: только с общими целями и взаимным гендерным фильтром.\n" +
    "4. Отмечаешь тех, кто нравится. Если симпатия взаимная — приходит контакт и вопрос-ледокол для старта.\n\n" +
    "Никаких случайных чатов и спама: контакт виден только после взаимного выбора.",
  who:
    "<b>Кому подходит</b>\n\n" +
    "Тем, кто ищет отношения, друзей или полезные знакомства и устал от случайных свайпов и шумных чатов.\n\n" +
    "Тем, кому важно, чтобы человек рядом понимал с полуслова: совпадал по темпу мысли и умению чувствовать.\n\n" +
    "Возраст — от 18 лет. Цели и интересы каждый указывает сам(а), поэтому в одной ленте оказываются люди с похожими намерениями.",
  why:
    "<b>Зачем IQ и EQ</b>\n\n" +
    "<b>IQ</b> — про то, как ты замечаешь закономерности и решаешь задачи.\n" +
    "<b>EQ</b> — про то, как ты понимаешь свои эмоции и чувства других.\n\n" +
    "Люди из одной категории по этим двум осям чаще понимают друг друга с полуслова. Мы не вешаем ярлыки: тест короткий и игровой, это повод для саморефлексии, а не диагноз.\n\n" +
    "Не хочется проходить тест — можно указать уровни самому(ой).",
  privacy:
    "<b>Приватность и безопасность</b>\n\n" +
    "— Точный адрес не хранится: только округлённые координаты (примерно до 1 км) и примерное расстояние.\n" +
    "— Можно включить «Скрывать расстояние»: тогда тебя не увидят по расстоянию, и ты не увидишь его у других.\n" +
    "— Контакт (@username) и вопрос-ледокол открываются только после взаимной симпатии.\n" +
    "— Анкета видна только людям из твоей категории с общими целями — не всем подряд.\n" +
    "— Есть идея или нашёл(ла) проблему? Напиши в разделе «Профиль» → «Предложить идею».",
  free:
    "<b>Проект полностью бесплатный</b>\n\n" +
    "Никаких подписок, платных функций и скрытых платежей — и это принципиально. IQEQ создан не для того, чтобы зарабатывать на знакомствах, а чтобы люди находили друг друга по уму, эмпатии и общим интересам.\n\n" +
    "Но бесплатному проекту без рекламы непросто: он растёт только силами самих людей. Если тебе откликается идея — расскажи об IQEQ друзьям и знакомым. Это займёт минуту, а для нас это главная помощь.\n\n" +
    "Жми «Поделиться с друзьями» — Telegram сам предложит, кому отправить.\n\n" +
    "Тестируй и пиши отзывы: что не так, чего не хватает, что улучшить. Кнопка «Предложить идею» — в разделе «Профиль». Автор читает всё и учитывает пожелания в обновлениях.",
};
const FALLBACK_TEXT = "Не понял сообщение. Нажми /start, чтобы открыть IQEQ.";

function mainKeyboard(): any {
  const rows: any[][] = [];
  if (MINIAPP_URL) rows.push([{ text: "Открыть IQEQ", web_app: { url: MINIAPP_URL } }]);
  rows.push([{ text: "Поделиться с друзьями", url: SHARE_URL }]);
  rows.push([
    { text: "Как это работает", callback_data: "about:how" },
    { text: "Кому подходит", callback_data: "about:who" },
  ]);
  rows.push([
    { text: "Зачем IQ и EQ", callback_data: "about:why" },
    { text: "Приватность", callback_data: "about:privacy" },
  ]);
  rows.push([{ text: "Проект бесплатный", callback_data: "about:free" }]);
  return { inline_keyboard: rows };
}

async function logDebug(msg: string): Promise<void> {
  try {
    const db = dbClient();
    await db.from("debug_log").insert({ msg: msg.slice(0, 2000) });
  } catch (e) {
    console.error("logDebug failed", e);
  }
}

async function tgCall(method: string, payload: Record<string, unknown>): Promise<any> {
  try {
    const res = await fetch(`${TG_API}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (e) {
    console.error("tgCall error", method, e);
    return null;
  }
}

async function sendWelcome(chatId: number, caption: string): Promise<void> {
  try {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
    form.append("reply_markup", JSON.stringify(mainKeyboard()));
    form.append("photo", new Blob([decodeBase64(WELCOME_B64)], { type: "image/png" }), "welcome.png");
    const res = await fetch(`${TG_API}/sendPhoto`, { method: "POST", body: form });
    if (!res.ok) {
      const body = await res.text();
      console.error("sendPhoto failed", res.status, body);
      await logDebug(`sendPhoto failed chat=${chatId} status=${res.status} body=${body}`);
    } else {
      await logDebug(`sendPhoto ok chat=${chatId}`);
    }
  } catch (e) {
    console.error("sendWelcome error", e);
    await logDebug(`sendWelcome error chat=${chatId} ${String(e)}`);
  }
}

async function handleTelegramUpdate(update: any): Promise<void> {
  const cb = update.callback_query;
  if (cb) {
    const data = String(cb.data ?? "");
    const msg = cb.message;
    await tgCall("answerCallbackQuery", { callback_query_id: cb.id });
    if (data.startsWith("about:") && msg) {
      const section = data.slice(6);
      const text = section === "main" ? MAIN_CAPTION : ABOUT_TEXTS[section] ?? MAIN_CAPTION;
      if (msg.photo) {
        await tgCall("editMessageCaption", {
          chat_id: msg.chat.id,
          message_id: msg.message_id,
          caption: text,
          parse_mode: "HTML",
          reply_markup: mainKeyboard(),
        });
      } else {
        await tgCall("editMessageText", {
          chat_id: msg.chat.id,
          message_id: msg.message_id,
          text,
          parse_mode: "HTML",
          reply_markup: mainKeyboard(),
        });
      }
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.chat) return;
  const chatId = msg.chat.id;
  const text = String(msg.text ?? "").trim();
  await logDebug(`message chat=${chatId} text=${text.slice(0, 100)}`);
  if (text === "/start" || text.startsWith("/start ")) {
    await sendWelcome(chatId, MAIN_CAPTION);
  } else if (text === "/help" || text.startsWith("/help ")) {
    await sendWelcome(chatId, HELP_TEXT);
  } else if (text) {
    await tgCall("sendMessage", {
      chat_id: chatId,
      text: FALLBACK_TEXT,
      parse_mode: "HTML",
      reply_markup: mainKeyboard(),
    });
  }
}

async function notifyOne(targetId: number, peer: any, icebreaker: string): Promise<void> {
  const link = peer.username ? `https://t.me/${peer.username}` : `tg://user?id=${peer.id}`;
  const text =
    "💘 <b>Взаимная симпатия!</b>\n\n" +
    `Тебе ответил(а) <b>${escapeHtml(peer.display_name || "кто-то")}</b> — ${escapeHtml(link)}\n\n` +
    `Ледокол для старта: <i>${escapeHtml(icebreaker)}</i>`;
  const payload: Record<string, unknown> = { chat_id: targetId, text, parse_mode: "HTML" };
  if (MINIAPP_URL) {
    payload.reply_markup = { inline_keyboard: [[{ text: "💬 Открыть IQEQ", web_app: { url: MINIAPP_URL } }]] };
  }
  await tgCall("sendMessage", payload);
}

async function notifyMatch(first: any, second: any, icebreaker: string): Promise<void> {
  await notifyOne(first.id, second, icebreaker);
  await notifyOne(second.id, first, icebreaker);
}

async function notifyFeedback(adminId: number | null, user: any, text: string, category: string): Promise<void> {
  if (!adminId) return;
  const label = CATEGORY_LABELS[category] ?? "Другое";
  const who = escapeHtml(user.display_name || "Пользователь");
  const contact = user.username ? `@${user.username}` : `id ${user.id}`;
  const message =
    `💡 <b>Новое сообщение из IQEQ — ${label}</b>\n\n` +
    `От: <b>${who}</b> (${escapeHtml(contact)}, id ${user.id})\n\n` +
    escapeHtml(text);
  await tgCall("sendMessage", { chat_id: adminId, text: message, parse_mode: "HTML" });
}

// ======================= БД и логика =======================

function dbClient() {
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function ensureUser(db: any, tg: TgUser): Promise<any> {
  const { data: existing } = await db.from("users").select("*").eq("id", tg.id).maybeSingle();
  if (!existing) {
    const { data, error } = await db
      .from("users")
      .insert({
        id: tg.id,
        username: tg.username,
        display_name: (tg.first_name || "Гость").slice(0, 32),
        looking_for: "any",
        goals: [],
        interests: [],
        bio: "",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data;
  }
  if ((existing.username ?? null) !== (tg.username ?? null)) {
    const { data } = await db
      .from("users")
      .update({ username: tg.username, updated_at: new Date().toISOString() })
      .eq("id", tg.id)
      .select("*")
      .single();
    return data ?? existing;
  }
  return existing;
}

function isProfileComplete(user: any): boolean {
  return Boolean(
    user.display_name &&
      user.age &&
      user.city &&
      (user.gender === "male" || user.gender === "female") &&
      Array.isArray(user.goals) &&
      user.goals.length > 0 &&
      Array.isArray(user.interests) &&
      user.interests.length >= 3 &&
      user.iq_level != null &&
      user.eq_level != null,
  );
}

async function photosForUser(db: any, userId: number): Promise<any[]> {
  const { data } = await db.from("photos").select("id").eq("user_id", userId).order("id", { ascending: true });
  return data ?? [];
}

async function profileEnvelope(db: any, user: any, req: Request): Promise<Response> {
  const photos = await photosForUser(db, user.id);
  const photoOut = [];
  for (const p of photos) photoOut.push({ id: p.id, url: await photoUrl(req, p.id) });
  return json({
    profile: {
      id: user.id,
      username: user.username ?? null,
      display_name: user.display_name || "",
      age: user.age ?? null,
      city: user.city ?? null,
      gender: user.gender ?? null,
      looking_for: user.looking_for || "any",
      goals: user.goals ?? [],
      interests: user.interests ?? [],
      bio: user.bio || "",
      iq_level: user.iq_level ?? null,
      eq_level: user.eq_level ?? null,
      iq_verified: Boolean(user.iq_verified),
      eq_verified: Boolean(user.eq_verified),
      has_location: user.lat != null && user.lon != null,
      hide_distance: Boolean(user.hide_distance),
      photos: photoOut,
      profile_complete: isProfileComplete(user),
    },
  });
}

function shared(me: any, other: any, attr: "goals" | "interests"): string[] {
  const theirs = new Set<string>(other[attr] ?? []);
  return ((me[attr] ?? []) as string[]).filter((item) => theirs.has(item));
}

function genderCompatible(a: any, b: any): boolean {
  if (a.gender !== "male" && a.gender !== "female") return false;
  if (b.gender !== "male" && b.gender !== "female") return false;
  const aOk = a.looking_for === "any" || a.looking_for === b.gender;
  const bOk = b.looking_for === "any" || b.looking_for === a.gender;
  return aOk && bOk;
}

function isCompatible(me: any, other: any): boolean {
  if (other.id === me.id || !isProfileComplete(other)) return false;
  if (other.iq_level !== me.iq_level || other.eq_level !== me.eq_level) return false;
  if (shared(me, other, "goals").length === 0) return false;
  return genderCompatible(me, other);
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const phi1 = lat1 * rad;
  const phi2 = lat2 * rad;
  const dPhi = (lat2 - lat1) * rad;
  const dLambda = (lon2 - lon1) * rad;
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * 6371.0 * Math.asin(Math.sqrt(a));
}

function roundedDistanceKm(
  lat1: number | null,
  lon1: number | null,
  lat2: number | null,
  lon2: number | null,
): number | null {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const d = haversineKm(lat1, lon1, lat2, lon2);
  if (d < 1) return Math.round(d * 10) / 10;
  if (d < 10) return Math.round(d);
  if (d < 100) return Math.round(d / 5) * 5;
  return Math.round(d / 10) * 10;
}

function distanceKm(me: any, other: any): number | null {
  if (me.hide_distance || other.hide_distance) return null;
  return roundedDistanceKm(me.lat, me.lon, other.lat, other.lon);
}

async function primaryPhotoIds(db: any, userIds: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (!userIds.length) return map;
  const { data } = await db.from("photos").select("id,user_id").in("user_id", userIds).order("user_id", { ascending: true }).order("id", { ascending: true });
  for (const row of data ?? []) {
    if (!map.has(row.user_id)) map.set(row.user_id, row.id);
  }
  return map;
}

async function cardOut(me: any, other: any, req: Request, photoId?: number): Promise<any> {
  return {
    id: other.id,
    display_name: other.display_name || "",
    age: other.age || 0,
    city: other.city || "",
    goals: other.goals ?? [],
    interests: other.interests ?? [],
    shared_interests: shared(me, other, "interests"),
    shared_goals: shared(me, other, "goals"),
    bio: other.bio || "",
    iq_level: other.iq_level || 1,
    eq_level: other.eq_level || 1,
    iq_verified: Boolean(other.iq_verified),
    eq_verified: Boolean(other.eq_verified),
    distance_km: distanceKm(me, other),
    photo_url: photoId != null ? await photoUrl(req, photoId) : null,
  };
}

function icebreakerFor(aId: number, bId: number): string {
  const lo = Math.min(aId, bId);
  const hi = Math.max(aId, bId);
  let hash = 0;
  const key = `${lo}:${hi}`;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return ICE_BREAKERS[hash % ICE_BREAKERS.length];
}

function telegramLink(user: any): string {
  return user.username ? `https://t.me/${user.username}` : `tg://user?id=${user.id}`;
}

async function matchOut(me: any, other: any, matchedAt: string, req: Request, photoId?: number): Promise<any> {
  const base = await cardOut(me, other, req, photoId);
  return {
    ...base,
    username: other.username ?? null,
    telegram_link: telegramLink(other),
    icebreaker: icebreakerFor(me.id, other.id),
    matched_at: matchedAt,
  };
}

async function listCandidates(db: any, me: any): Promise<any[]> {
  const { data: decidedRows } = await db.from("decisions").select("to_id").eq("from_id", me.id);
  const decided = new Set((decidedRows ?? []).map((r: any) => Number(r.to_id)));
  const { data: rows } = await db
    .from("users")
    .select("*")
    .eq("iq_level", me.iq_level)
    .eq("eq_level", me.eq_level)
    .neq("id", me.id);
  const candidates = (rows ?? []).filter((other: any) => !decided.has(Number(other.id)) && isCompatible(me, other));
  const sortKey = (other: any): [number, number, number, number] => {
    const dist = distanceKm(me, other);
    return [
      -shared(me, other, "interests").length,
      -shared(me, other, "goals").length,
      dist == null ? Number.POSITIVE_INFINITY : dist,
      Number(other.id),
    ];
  };
  candidates.sort((a: any, b: any) => {
    const ka = sortKey(a);
    const kb = sortKey(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return 0;
  });
  return candidates.slice(0, 30);
}

async function getDecision(db: any, fromId: number, toId: number): Promise<any | null> {
  const { data } = await db.from("decisions").select("*").eq("from_id", fromId).eq("to_id", toId).maybeSingle();
  return data ?? null;
}

async function decide(db: any, fromId: number, toId: number, kind: string): Promise<void> {
  const { error } = await db
    .from("decisions")
    .upsert({ from_id: fromId, to_id: toId, kind, created_at: new Date().toISOString() }, { onConflict: "from_id,to_id" });
  if (error) throw new Error(error.message);
}

async function listMatches(db: any, me: any, req: Request): Promise<any[]> {
  const { data: liked } = await db.from("decisions").select("to_id").eq("from_id", me.id).eq("kind", "like");
  const likedIds = (liked ?? []).map((r: any) => Number(r.to_id));
  if (!likedIds.length) return [];
  const { data: reciprocal } = await db.from("decisions").select("from_id,created_at").eq("to_id", me.id).eq("kind", "like").in("from_id", likedIds);
  if (!reciprocal || !reciprocal.length) return [];
  const byId = new Map<number, string>();
  for (const r of reciprocal) byId.set(Number(r.from_id), r.created_at);
  const { data: others } = await db.from("users").select("*").in("id", [...byId.keys()]);
  const complete = (others ?? []).filter((o: any) => isProfileComplete(o));
  const primary = await primaryPhotoIds(db, complete.map((o: any) => Number(o.id)));
  const matches = [];
  for (const other of complete) {
    matches.push(await matchOut(me, other, byId.get(Number(other.id)) ?? new Date().toISOString(), req, primary.get(Number(other.id))));
  }
  matches.sort((a: any, b: any) => (a.matched_at < b.matched_at ? 1 : a.matched_at > b.matched_at ? -1 : 0));
  return matches;
}

// ======================= валидация =======================

const PROFILE_ERRORS = {
  display_name: "Имя: от 2 до 32 символов",
  age: "Возраст должен быть от 18 до 99 лет",
  city: "Город: от 2 до 60 символов",
  gender: "Выбери, кто ты",
  looking_for: "Некорректный параметр «кого искать»",
  goals: "Выбери хотя бы одну цель знакомства",
  interests: "Выбери от 3 до 8 интересов из списка",
  bio: "О себе: не больше 300 символов",
};

function validateProfile(body: any): { ok: true; value: any } | { ok: false; detail: string } {
  if (!body || typeof body !== "object") return { ok: false, detail: "Некорректные данные" };
  const displayName = typeof body.display_name === "string" ? body.display_name.trim() : "";
  if (displayName.length < 2 || displayName.length > 32) return { ok: false, detail: PROFILE_ERRORS.display_name };
  const age = Number(body.age);
  if (!Number.isInteger(age) || age < 18 || age > 99) return { ok: false, detail: PROFILE_ERRORS.age };
  const city = typeof body.city === "string" ? body.city.trim() : "";
  if (city.length < 2 || city.length > 60) return { ok: false, detail: PROFILE_ERRORS.city };
  const gender = body.gender;
  if (gender !== "male" && gender !== "female") return { ok: false, detail: PROFILE_ERRORS.gender };
  const lookingFor = body.looking_for ?? "any";
  if (lookingFor !== "male" && lookingFor !== "female" && lookingFor !== "any") return { ok: false, detail: PROFILE_ERRORS.looking_for };
  const goalsRaw = body.goals;
  if (!Array.isArray(goalsRaw)) return { ok: false, detail: PROFILE_ERRORS.goals };
  const goals: string[] = [];
  for (const g of goalsRaw) {
    if (typeof g !== "string" || !(g in GOALS)) return { ok: false, detail: PROFILE_ERRORS.goals };
    if (!goals.includes(g)) goals.push(g);
  }
  if (goals.length < 1 || goals.length > 3) return { ok: false, detail: PROFILE_ERRORS.goals };
  const interestsRaw = body.interests;
  if (!Array.isArray(interestsRaw)) return { ok: false, detail: PROFILE_ERRORS.interests };
  const interests: string[] = [];
  for (const i of interestsRaw) {
    if (typeof i !== "string" || !INTERESTS.includes(i)) return { ok: false, detail: PROFILE_ERRORS.interests };
    if (!interests.includes(i)) interests.push(i);
  }
  if (interests.length < 3 || interests.length > 8) return { ok: false, detail: PROFILE_ERRORS.interests };
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  if (bio.length > 300) return { ok: false, detail: PROFILE_ERRORS.bio };
  return {
    ok: true,
    value: {
      display_name: displayName,
      age,
      city,
      gender,
      looking_for: lookingFor,
      goals,
      interests,
      bio,
      updated_at: new Date().toISOString(),
    },
  };
}

function detectImageExt(data: Uint8Array): string | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return ".jpg";
  if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return ".png";
  if (data.length >= 12 && data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46 && data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50) return ".webp";
  return null;
}

// ======================= API =======================

async function handleApi(req: Request, path: string, url: URL, db: any): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (method === "GET" && path === "/api/health") return json({ status: "ok" });
  if (method === "GET" && path === "/api/meta") {
    return json({
      goals: GOALS,
      interests: INTERESTS,
      genders: GENDERS,
      looking_for: LOOKING_FOR,
      iq_levels: IQ_LEVEL_LABELS,
      eq_levels: EQ_LEVEL_LABELS,
    });
  }
  if (method === "POST" && path === "/api/client-log") {
    try {
      const raw = await req.text();
      await logDebug(`client-log ${raw.slice(0, 600)}`);
    } catch {
      // лог — не повод ломать ответ
    }
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (method === "GET" && path.startsWith("/api/photos/")) {
    const m = path.match(/^\/api\/photos\/(\d+)$/);
    if (!m) return json({ detail: "Not Found" }, 404);
    const photoId = Number(m[1]);
    const s = url.searchParams.get("s") ?? "";
    const expected = await photoSignature(photoId);
    if (!s || s !== expected) return err(403, "Ссылка на фото недействительна");
    const { data: photo } = await db.from("photos").select("id,data_b64,content_type").eq("id", photoId).maybeSingle();
    if (!photo || !photo.data_b64) return err(404, "Фото не найдено");
    const bytes = decodeBase64(photo.data_b64);
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": photo.content_type || "image/jpeg",
        "cache-control": "private, max-age=86400",
        ...CORS_HEADERS,
      },
    });
  }

  // всё остальное /api/* требует авторизации
  if (!path.startsWith("/api/")) return null;
  const tg = await authUser(req);
  if (!tg) return err(401, "Нужна авторизация через Telegram");
  const me0 = await ensureUser(db, tg);

  if (method === "GET" && path === "/api/me") return await profileEnvelope(db, me0, req);

  if (method === "PUT" && path === "/api/me") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return err(422, "Некорректный JSON");
    }
    const parsed = validateProfile(body);
    if (!parsed.ok) return err(422, parsed.detail);
    const { data, error } = await db.from("users").update(parsed.value).eq("id", me0.id).select("*").single();
    if (error) return err(500, error.message);
    return await profileEnvelope(db, data, req);
  }

  if (method === "PUT" && path === "/api/me/levels") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return err(422, "Некорректный JSON");
    }
    const iq = body?.iq_level;
    const eq = body?.eq_level;
    if (iq == null && eq == null) return err(422, "Укажи хотя бы один уровень");
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (iq != null) {
      if (![1, 2, 3].includes(iq)) return err(422, "Уровень IQ: 1–3");
      if (me0.iq_verified) return err(409, "IQ уже подтверждён тестом — перепройди тест, чтобы изменить уровень");
      patch.iq_level = iq;
    }
    if (eq != null) {
      if (![1, 2, 3].includes(eq)) return err(422, "Уровень EQ: 1–3");
      if (me0.eq_verified) return err(409, "EQ уже подтверждён тестом — перепройди тест, чтобы изменить уровень");
      patch.eq_level = eq;
    }
    const { data, error } = await db.from("users").update(patch).eq("id", me0.id).select("*").single();
    if (error) return err(500, error.message);
    return await profileEnvelope(db, data, req);
  }

  if (method === "PUT" && path === "/api/me/location") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return err(422, "Некорректный JSON");
    }
    const lat = Number(body?.lat);
    const lon = Number(body?.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return err(422, "Некорректные координаты");
    }
    // округляем примерно до 1 км — точный адрес не храним
    const roundedLat = Math.round(lat * 100) / 100;
    const roundedLon = Math.round(lon * 100) / 100;
    const { data, error } = await db
      .from("users")
      .update({ lat: roundedLat, lon: roundedLon, updated_at: new Date().toISOString() })
      .eq("id", me0.id)
      .select("*")
      .single();
    if (error) return err(500, error.message);
    return await profileEnvelope(db, data, req);
  }

  if (method === "DELETE" && path === "/api/me/location") {
    const { data, error } = await db
      .from("users")
      .update({ lat: null, lon: null, updated_at: new Date().toISOString() })
      .eq("id", me0.id)
      .select("*")
      .single();
    if (error) return err(500, error.message);
    return await profileEnvelope(db, data, req);
  }

  if (method === "PUT" && path === "/api/me/privacy") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return err(422, "Некорректный JSON");
    }
    if (typeof body?.hide_distance !== "boolean") return err(422, "hide_distance должен быть true/false");
    const { data, error } = await db
      .from("users")
      .update({ hide_distance: body.hide_distance, updated_at: new Date().toISOString() })
      .eq("id", me0.id)
      .select("*")
      .single();
    if (error) return err(500, error.message);
    return await profileEnvelope(db, data, req);
  }

  if (method === "POST" && path === "/api/me/photos") {
    const existing = await photosForUser(db, me0.id);
    if (existing.length >= MAX_PHOTOS) {
      return err(409, `Можно загрузить не больше ${MAX_PHOTOS} фото — удали одно, чтобы добавить новое`);
    }
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return err(422, "Файл не передан");
    }
    const file = form.get("file");
    if (!file || typeof file === "string") return err(422, "Файл не передан");
    const blob = file as File;
    if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type)) {
      return err(415, "Формат не поддерживается: нужен JPEG, PNG или WebP");
    }
    if (blob.size > MAX_PHOTO_BYTES) return err(413, "Фото больше 5 МБ — выбери поменьше");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const ext = detectImageExt(bytes);
    if (!ext) return err(415, "Файл не похож на изображение");
    const { error } = await db.from("photos").insert({
      user_id: me0.id,
      filename: `photo${ext}`,
      content_type: blob.type,
      data_b64: encodeBase64(bytes),
    });
    if (error) return err(500, error.message);
    return await profileEnvelope(db, me0, req);
  }

  const photoDel = path.match(/^\/api\/me\/photos\/(\d+)$/);
  if (method === "DELETE" && photoDel) {
    const photoId = Number(photoDel[1]);
    const { data: photo } = await db.from("photos").select("id,user_id").eq("id", photoId).maybeSingle();
    if (!photo || Number(photo.user_id) !== Number(me0.id)) return err(404, "Фото не найдено");
    const { error } = await db.from("photos").delete().eq("id", photoId);
    if (error) return err(500, error.message);
    return await profileEnvelope(db, me0, req);
  }

  if (method === "POST" && path === "/api/feedback") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return err(422, "Некорректный JSON");
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 5 || text.length > 1000) return err(422, "Сообщение: от 5 до 1000 символов");
    const category = ["idea", "bug", "review", "other"].includes(body?.category) ? body.category : "other";
    const cutoff = new Date(Date.now() - 30 * 1000).toISOString();
    const { data: recent } = await db
      .from("feedback")
      .select("id")
      .eq("user_id", me0.id)
      .gte("created_at", cutoff)
      .limit(1);
    if (recent && recent.length) return err(429, "Слишком часто — попробуй отправить чуть позже");
    const { error } = await db.from("feedback").insert({ user_id: me0.id, text, category });
    if (error) return err(500, error.message);
    await notifyFeedback(ADMIN_ID, me0, text, category);
    return json({ ok: true });
  }

  if (method === "GET" && path === "/api/geo/search") {
    const q = (url.searchParams.get("q") ?? "").trim();
    if (q.length < 2 || q.length > 120) return err(422, "Запрос: от 2 до 120 символов");
    try {
      const params = new URLSearchParams({ format: "jsonv2", limit: "5", "accept-language": "ru", q });
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
        headers: { "User-Agent": "IQEQ/3.0 (Telegram Mini App; bot @iqeqmarkbot)" },
      });
      if (!res.ok) throw new Error(`nominatim ${res.status}`);
      const data = await res.json();
      const items = [];
      for (const item of Array.isArray(data) ? data : []) {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const name = String(item.name ?? "").trim();
        const display = String(item.display_name ?? "").trim();
        const label = display ? display.split(",").map((s: string) => s.trim()).filter(Boolean).slice(0, 3).join(", ") || name : name;
        if (label) items.push({ label, lat, lon });
      }
      return json({ items });
    } catch (e) {
      console.error("geocode error", e);
      return err(502, "Геопоиск временно недоступен — выбери город из списка или поделись геолокацией");
    }
  }

  if (method === "GET" && path === "/api/quiz") {
    return json({
      iq: IQ_QUESTIONS.map((q) => ({ id: q.id, text: q.text, options: q.options })),
      eq: EQ_QUESTIONS.map((q) => ({ id: q.id, text: q.text })),
      eq_scale: EQ_SCALE,
    });
  }

  async function parseAnswers(): Promise<Record<number, number> | null> {
    try {
      const body = await req.json();
      const answers = body?.answers;
      if (!answers || typeof answers !== "object") return null;
      const out: Record<number, number> = {};
      for (const [k, v] of Object.entries(answers)) out[Number(k)] = Number(v);
      return out;
    } catch {
      return null;
    }
  }

  if (method === "POST" && path === "/api/quiz/iq") {
    const answers = await parseAnswers();
    if (!answers) return err(422, "Нужно ответить на все вопросы теста IQ");
    if (Object.keys(answers).length !== IQ_QUESTIONS.length) return err(422, "Нужно ответить на все вопросы теста IQ");
    let score = 0;
    for (const q of IQ_QUESTIONS) {
      const a = answers[q.id];
      if (!Number.isInteger(a) || a < 0 || a >= q.options.length) return err(422, "Недопустимый вариант ответа");
      if (a === q.correct) score += 1;
    }
    const total = IQ_QUESTIONS.length;
    const level = iqLevelFor(score, total);
    const { error } = await db
      .from("users")
      .update({ iq_level: level, iq_score: score, iq_verified: true, updated_at: new Date().toISOString() })
      .eq("id", me0.id);
    if (error) return err(500, error.message);
    return json({ level, label: IQ_LEVEL_LABELS[level], score, max_score: total, verified: true });
  }

  if (method === "POST" && path === "/api/quiz/eq") {
    const answers = await parseAnswers();
    if (!answers) return err(422, "Нужно ответить на все вопросы теста EQ");
    if (Object.keys(answers).length !== EQ_QUESTIONS.length) return err(422, "Нужно ответить на все вопросы теста EQ");
    let sum = 0;
    for (const q of EQ_QUESTIONS) {
      const a = answers[q.id];
      if (!Number.isInteger(a) || a < 1 || a > 5) return err(422, "Ответы EQ должны быть от 1 до 5");
      sum += q.reverse ? 6 - a : a;
    }
    const total = 4 * EQ_QUESTIONS.length + EQ_QUESTIONS.length;
    const level = eqLevelFor(sum);
    const { error } = await db
      .from("users")
      .update({ eq_level: level, eq_score: sum, eq_verified: true, updated_at: new Date().toISOString() })
      .eq("id", me0.id);
    if (error) return err(500, error.message);
    return json({ level, label: EQ_LEVEL_LABELS[level], score: sum, max_score: total, verified: true });
  }

  if (method === "GET" && path === "/api/feed") {
    if (!isProfileComplete(me0)) return err(409, "Сначала заполни профиль и укажи IQ и EQ");
    const candidates = await listCandidates(db, me0);
    const primary = await primaryPhotoIds(db, candidates.map((c: any) => Number(c.id)));
    const items = [];
    for (const other of candidates) items.push(await cardOut(me0, other, req, primary.get(Number(other.id))));
    return json({ items });
  }

  const feedAction = path.match(/^\/api\/feed\/(\d+)\/(like|pass)$/);
  if (method === "POST" && feedAction) {
    if (!isProfileComplete(me0)) return err(409, "Сначала заполни профиль и укажи IQ и EQ");
    const targetId = Number(feedAction[1]);
    const action = feedAction[2];
    const { data: target } = await db.from("users").select("*").eq("id", targetId).maybeSingle();
    if (!target || Number(target.id) === Number(me0.id) || !isProfileComplete(target)) return err(404, "Пользователь не найден");
    if (action === "pass") {
      await decide(db, me0.id, targetId, "pass");
      return json({ matched: false, match: null });
    }
    const existing = await getDecision(db, me0.id, targetId);
    const alreadyLiked = existing != null && existing.kind === "like";
    await decide(db, me0.id, targetId, "like");
    const reverse = await getDecision(db, targetId, me0.id);
    if (reverse && reverse.kind === "like") {
      const primary = await primaryPhotoIds(db, [targetId]);
      const match = await matchOut(me0, target, reverse.created_at, req, primary.get(targetId));
      if (!alreadyLiked) await notifyMatch(me0, target, icebreakerFor(me0.id, targetId));
      return json({ matched: true, match });
    }
    return json({ matched: false, match: null });
  }

  if (method === "GET" && path === "/api/matches") {
    if (!isProfileComplete(me0)) return err(409, "Сначала заполни профиль и укажи IQ и EQ");
    return json({ items: await listMatches(db, me0, req) });
  }

  return err(404, "Not Found");
}

// ======================= точка входа =======================

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  try {
    const url = new URL(req.url);
    let path = url.pathname;
    const marker = "/iqeq";
    const idx = path.indexOf(marker);
    if (idx >= 0) path = path.slice(idx + marker.length) || "/";
    const db = dbClient();

    if (path === "/telegram/webhook") {
      if (req.method !== "POST") return err(405, "Method Not Allowed");
      const secret = (await sha256Hex(BOT_TOKEN)).slice(0, 48);
      const incoming = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
      if (incoming !== secret) return err(403, "Bad webhook secret");
      const update = await req.json();
      // обрабатываем и отвечаем 200, ошибки логируем
      try {
        await handleTelegramUpdate(update);
      } catch (e) {
        console.error("telegram update error", e);
        await logDebug(`update error ${String(e)}`);
      }
      return json({ ok: true });
    }

    const apiResponse = await handleApi(req, path, url, db);
    if (apiResponse) return apiResponse;
    return err(404, "Not Found");
  } catch (e) {
    console.error("unhandled error", e);
    return err(500, "Внутренняя ошибка сервера");
  }
});

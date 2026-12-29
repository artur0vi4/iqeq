/**
 * Минимальная собственная инициализация Telegram Mini App.
 *
 * Не зависим от внешнего скрипта telegram.org/js/telegram-web-app.js: в РФ он часто
 * недоступен с мобильных сетей, и тогда приложение оставалось без initData.
 * Telegram передаёт данные запуска прямо в hash URL:
 *   #tgWebAppData=<initData>&tgWebAppVersion=...&tgWebAppPlatform=android&tgWebAppThemeParams=<json>
 */

export interface TgLocationManager {
  isLocationAvailable: boolean;
  init(callback: () => void): void;
  getLocation(
    callback: (location: { latitude: number; longitude: number } | null) => void,
  ): void;
}

export interface TgWebApp {
  initData: string;
  ready(): void;
  expand(): void;
  themeParams?: Record<string, string>;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  LocationManager?: TgLocationManager;
}

declare global {
  interface Window {
    Telegram?: { WebApp: TgWebApp };
  }
}

export interface TelegramLaunch {
  initData: string;
  version: string;
  platform: string;
  themeParams: Record<string, string>;
  startParam: string;
}

function parseParams(raw: string): URLSearchParams {
  try {
    return new URLSearchParams(raw);
  } catch {
    return new URLSearchParams();
  }
}

function parseTelegramLaunch(): TelegramLaunch {
  const hashParams = parseParams(window.location.hash.replace(/^#/, ""));
  const queryParams = parseParams(window.location.search.replace(/^\?/, ""));
  const pick = (key: string): string => hashParams.get(key) ?? queryParams.get(key) ?? "";

  let initData = pick("tgWebAppData");
  // Некоторые клиенты отдают значение дважды закодированным.
  if (initData && !initData.includes("hash=") && initData.includes("%3D")) {
    try {
      initData = decodeURIComponent(initData);
    } catch {
      // оставляем как есть
    }
  }

  let themeParams: Record<string, string> = {};
  const rawTheme = pick("tgWebAppThemeParams");
  if (rawTheme) {
    try {
      themeParams = JSON.parse(rawTheme) as Record<string, string>;
    } catch {
      themeParams = {};
    }
  }

  return {
    initData,
    version: pick("tgWebAppVersion"),
    platform: pick("tgWebAppPlatform"),
    themeParams,
    startParam: pick("tgWebAppStartParam"),
  };
}

export const telegramLaunch: TelegramLaunch = parseTelegramLaunch();

/** initData: сначала из официального SDK (если он всё-таки загрузился), иначе из hash URL. */
export function getInitData(): string {
  const fromSdk = window.Telegram?.WebApp?.initData;
  return fromSdk && fromSdk.length > 0 ? fromSdk : telegramLaunch.initData;
}

export function getThemeParams(): Record<string, string> {
  const fromSdk = window.Telegram?.WebApp?.themeParams;
  if (fromSdk && Object.keys(fromSdk).length > 0) return fromSdk;
  return telegramLaunch.themeParams;
}

/** Применяет цвета темы Telegram к CSS-переменным --tg-theme-*. */
export function applyTelegramTheme(): void {
  const theme = getThemeParams();
  for (const [key, value] of Object.entries(theme)) {
    if (typeof value === "string" && value) {
      document.documentElement.style.setProperty(`--tg-theme-${key.replace(/_/g, "-")}`, value);
    }
  }
}

interface TgWebviewProxy {
  postEvent?: (eventType: string, eventData: string) => void;
}

/** Отправляет событие в нативный клиент Telegram (Android WebView / Telegram Desktop). */
export function tgPostEvent(eventType: string, eventData = ""): void {
  try {
    const proxy = (window as unknown as { TelegramWebviewProxy?: TgWebviewProxy }).TelegramWebviewProxy;
    proxy?.postEvent?.(eventType, eventData);
  } catch {
    // не критично
  }
}

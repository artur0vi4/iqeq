import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { API_BASE } from "./api";
import {
  applyTelegramTheme,
  getInitData,
  getThemeParams,
  telegramLaunch,
  tgPostEvent,
} from "./telegram";
import "./styles.css";

const TELEGRAM_SDK_URL = "https://telegram.org/js/telegram-web-app.js";

let reportsSent = 0;
const REPORT_LIMIT = 6;

function report(event: string, extra: Record<string, unknown> = {}): void {
  try {
    if (event !== "boot" && reportsSent >= REPORT_LIMIT) return;
    const body = JSON.stringify({
      event,
      ua: navigator.userAgent,
      platform: telegramLaunch.platform,
      hasTelegram: Boolean(window.Telegram?.WebApp),
      initDataLength: getInitData().length,
      ...extra,
    });
    if (event !== "boot") reportsSent += 1;
    void fetch(`${API_BASE}/api/client-log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // диагностика не должна ломать приложение
  }
}

function setupTelegram(): void {
  const webApp = window.Telegram?.WebApp;
  if (webApp) {
    try {
      webApp.ready();
      webApp.expand();
      const bg = getThemeParams().bg_color ?? "#141014";
      webApp.setHeaderColor?.(bg);
      webApp.setBackgroundColor?.(bg);
    } catch {
      // старые версии клиента могут не поддерживать часть методов
    }
  } else {
    // Без SDK говорим нативному клиенту напрямую, что приложение готово.
    tgPostEvent("web_app_ready");
    tgPostEvent("web_app_expand");
  }
  applyTelegramTheme();
}

/** Официальный SDK грузим в фоне (нужен для LocationManager и др.) — приложение его не ждёт. */
function loadTelegramSdk(timeoutMs = 6000): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Telegram?.WebApp?.initData) {
      resolve(true);
      return;
    }
    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      resolve(ok);
    };
    const script = document.createElement("script");
    script.src = TELEGRAM_SDK_URL;
    script.async = true;
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    document.head.appendChild(script);
    window.setTimeout(() => finish(Boolean(window.Telegram?.WebApp)), timeoutMs);
  });
}

async function enhanceWithSdk(): Promise<void> {
  const loaded = await loadTelegramSdk();
  if (!loaded) return;
  setupTelegram();
  report("sdk_loaded");
}

window.addEventListener("error", (event) => {
  const source = String(event.filename ?? "");
  // Кросс-доменные ошибки (обычно из-за недоступного telegram.org SDK) приходят как
  // бесполезное «Script error.» без деталей — не забиваем ими лог и не шлём десятки запросов.
  if (!source && (!event.message || event.message === "Script error.")) return;
  report("error", {
    message: event.message,
    source: source.slice(0, 200),
    line: event.lineno,
  });
});
window.addEventListener("unhandledrejection", (event) => {
  report("unhandledrejection", { message: String(event.reason).slice(0, 300) });
});

function bootstrap(): void {
  setupTelegram();
  report("boot");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  void enhanceWithSdk();
}

bootstrap();

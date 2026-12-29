import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

const TELEGRAM_SDK_URL = "https://telegram.org/js/telegram-web-app.js";

/**
 * Скрипт Telegram SDK грузим неблокирующе: если telegram.org недоступен или тормозит,
 * приложение всё равно отрисуется через timeout, а не зависнет на белом экране.
 */
function loadTelegramSdk(timeoutMs = 4000): Promise<void> {
  return new Promise((resolve) => {
    if (window.Telegram?.WebApp) {
      resolve();
      return;
    }
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      resolve();
    };
    const script = document.createElement("script");
    script.src = TELEGRAM_SDK_URL;
    script.async = true;
    script.onload = finish;
    script.onerror = finish;
    document.head.appendChild(script);
    window.setTimeout(finish, timeoutMs);
  });
}

function report(event: string, extra: Record<string, unknown> = {}): void {
  try {
    const body = JSON.stringify({
      event,
      ua: navigator.userAgent,
      hasTelegram: Boolean(window.Telegram?.WebApp),
      initDataLength: window.Telegram?.WebApp?.initData?.length ?? 0,
      ...extra,
    });
    void fetch("/api/client-log", {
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
  if (!webApp) return;
  try {
    webApp.ready();
    webApp.expand();
    const bg = webApp.themeParams?.bg_color ?? "#141014";
    webApp.setHeaderColor?.(bg);
    webApp.setBackgroundColor?.(bg);
  } catch {
    // старые версии клиента могут не поддерживать часть методов
  }
}

window.addEventListener("error", (event) => {
  report("error", {
    message: event.message,
    source: String(event.filename ?? "").slice(0, 200),
    line: event.lineno,
  });
});
window.addEventListener("unhandledrejection", (event) => {
  report("unhandledrejection", { message: String(event.reason).slice(0, 300) });
});

async function bootstrap(): Promise<void> {
  await loadTelegramSdk();
  setupTelegram();
  report("boot");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();

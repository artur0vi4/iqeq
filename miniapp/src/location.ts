export interface Coords {
  lat: number;
  lon: number;
}

function telegramLocation(): Promise<Coords> {
  const manager = window.Telegram?.WebApp?.LocationManager;
  if (!manager) {
    return Promise.reject(new Error("Telegram LocationManager недоступен"));
  }
  return new Promise<Coords>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("Не удалось получить геолокацию"));
      }
    }, 15000);

    manager.init(() => {
      if (!manager.isLocationAvailable) {
        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error("Геолокация недоступна на этом устройстве"));
        }
        return;
      }
      manager.getLocation((location) => {
        window.clearTimeout(timer);
        if (settled) return;
        settled = true;
        if (location) {
          resolve({ lat: location.latitude, lon: location.longitude });
        } else {
          reject(new Error("Не удалось получить геолокацию"));
        }
      });
    });
  });
}

function browserLocation(): Promise<Coords> {
  if (!navigator.geolocation) {
    return Promise.reject(
      new Error("На этом устройстве геолокация недоступна — нажми «🏙 Выбрать город»."),
    );
  }
  return new Promise<Coords>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
      () =>
        reject(
          new Error(
            "Доступ к геолокации не дан. Разреши его в настройках или нажми «🏙 Выбрать город».",
          ),
        ),
      { timeout: 15000, maximumAge: 60000 },
    );
  });
}

/** Координаты через Telegram LocationManager, с фоллбэком на браузерную геолокацию. */
export async function requestLocation(): Promise<Coords> {
  if (window.Telegram?.WebApp?.LocationManager) {
    try {
      return await telegramLocation();
    } catch {
      // На Telegram Desktop GPS обычно недоступен — пробуем браузерную геолокацию.
    }
  }
  return browserLocation();
}

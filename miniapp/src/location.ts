export interface Coords {
  lat: number;
  lon: number;
}

/** Запрашивает координаты через Telegram LocationManager, а в браузере — через геолокацию. */
export async function requestLocation(): Promise<Coords> {
  const manager = window.Telegram?.WebApp?.LocationManager;

  if (manager) {
    return new Promise<Coords>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error("Не удалось получить геолокацию. Попробуй ещё раз."));
        }
      }, 15000);

      manager.init(() => {
        if (!manager.isLocationAvailable) {
          window.clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(new Error("Геолокация недоступна. Разреши доступ в настройках Telegram."));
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

  if (navigator.geolocation) {
    return new Promise<Coords>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) =>
          resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
        () => reject(new Error("Не удалось получить геолокацию")),
        { timeout: 15000, maximumAge: 60000 },
      );
    });
  }

  throw new Error("Геолокация не поддерживается на этом устройстве");
}

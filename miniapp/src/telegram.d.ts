/// <reference types="vite/client" />

export {};

interface TgLocationManager {
  isLocationAvailable: boolean;
  init(callback: () => void): void;
  getLocation(
    callback: (location: { latitude: number; longitude: number } | null) => void,
  ): void;
}

interface TgWebApp {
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

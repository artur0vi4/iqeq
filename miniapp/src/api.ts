import { getInitData } from "./telegram";

// Базовый адрес API: пусто — тот же домен (локальный FastAPI), иначе Supabase Edge Function.
export const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");
import type {
  DecisionResult,
  Gender,
  GeoPlace,
  Goal,
  LookingFor,
  MatchCard,
  Meta,
  PersonCard,
  Profile,
  Quiz,
  QuizResult,
} from "./types";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function authHeaders(): Record<string, string> {
  // initData: из SDK, если он загрузился, иначе из hash URL запуска Telegram.
  const initData = getInitData();
  // Локальная разработка в обычном браузере: работает только при DEV_AUTH=true на бэкенде.
  const devUser = import.meta.env.DEV && !initData ? "990001:Tester:test_user" : null;
  const headers: Record<string, string> = {};
  if (initData) headers["X-Telegram-Init-Data"] = initData;
  if (devUser) headers["X-Dev-User"] = devUser;
  return headers;
}

async function throwApiError(response: Response): Promise<never> {
  let detail = `Ошибка ${response.status}`;
  try {
    const data = (await response.json()) as {
      detail?: string | { msg?: string }[];
    };
    if (typeof data.detail === "string") {
      detail = data.detail;
    } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
      detail = String(data.detail[0].msg);
    }
  } catch {
    // ответ не JSON — оставляем общий текст ошибки
  }
  throw new ApiError(response.status, detail);
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers = authHeaders();
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${API_BASE}/api${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) await throwApiError(response);
  return (await response.json()) as T;
}

export interface ProfilePayload {
  display_name: string;
  age: number;
  city: string;
  gender: Gender;
  looking_for: LookingFor;
  goals: Goal[];
  interests: string[];
  bio: string;
}

export const api = {
  meta: () => request<Meta>("/meta"),
  me: () => request<{ profile: Profile | null }>("/me"),
  saveProfile: (payload: ProfilePayload) =>
    request<{ profile: Profile }>("/me", { method: "PUT", body: payload }),
  setLevels: (levels: { iq_level?: number; eq_level?: number }) =>
    request<{ profile: Profile }>("/me/levels", { method: "PUT", body: levels }),
  setLocation: (lat: number, lon: number) =>
    request<{ profile: Profile }>("/me/location", {
      method: "PUT",
      body: { lat, lon },
    }),
  clearLocation: () =>
    request<{ profile: Profile }>("/me/location", { method: "DELETE" }),
  searchPlaces: (query: string) =>
    request<{ items: GeoPlace[] }>(`/geo/search?q=${encodeURIComponent(query)}`),
  setPrivacy: (hideDistance: boolean) =>
    request<{ profile: Profile }>("/me/privacy", {
      method: "PUT",
      body: { hide_distance: hideDistance },
    }),
  sendFeedback: (text: string, category: "idea" | "bug" | "review" | "other") =>
    request<{ ok: boolean }>("/feedback", { method: "POST", body: { text, category } }),
  uploadPhoto: async (file: Blob) => {
    const form = new FormData();
    form.append("file", file, "photo.jpg");
    const response = await fetch(`${API_BASE}/api/me/photos`, {
      method: "POST",
      headers: authHeaders(),
      body: form,
    });
    if (!response.ok) await throwApiError(response);
    return (await response.json()) as { profile: Profile };
  },
  deletePhoto: (photoId: number) =>
    request<{ profile: Profile }>(`/me/photos/${photoId}`, { method: "DELETE" }),
  quiz: () => request<Quiz>("/quiz"),
  submitIq: (answers: Record<number, number>) =>
    request<QuizResult>("/quiz/iq", { method: "POST", body: { answers } }),
  submitEq: (answers: Record<number, number>) =>
    request<QuizResult>("/quiz/eq", { method: "POST", body: { answers } }),
  feed: () => request<{ items: PersonCard[] }>("/feed"),
  like: (id: number) =>
    request<DecisionResult>(`/feed/${id}/like`, { method: "POST" }),
  pass: (id: number) =>
    request<DecisionResult>(`/feed/${id}/pass`, { method: "POST" }),
  matches: () => request<{ items: MatchCard[] }>("/matches"),
};

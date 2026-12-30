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

/** fetch с таймаутом и повторами: сеть до зарубежных хостингов бывает нестабильной. */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  attempts = 3,
  timeoutMs = 15000,
): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      window.clearTimeout(timer);
      if (response.status >= 500 && attempt < attempts - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      return response;
    } catch (error) {
      window.clearTimeout(timer);
      lastError = error;
      if (attempt < attempts - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Сеть недоступна — попробуй ещё раз");
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers = authHeaders();
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetchWithRetry(`${API_BASE}/api${path}`, {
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
    // На удалённом API (Netlify) крупные запросы режутся сетью — шлём фото кусками по 12 КБ (base64).
    // Локальный FastAPI (API_BASE пуст) принимает файл целиком одним multipart-запросом.
    if (!API_BASE) {
      const form = new FormData();
      form.append("file", file, "photo.jpg");
      const response = await fetchWithRetry(`${API_BASE}/api/me/photos`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      if (!response.ok) await throwApiError(response);
      return (await response.json()) as { profile: Profile };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const CHUNK = 12000;
    const uploadId = `up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const contentType = file.type || "image/jpeg";
    let idx = 0;
    for (let offset = 0; offset < bytes.length; offset += CHUNK, idx += 1) {
      const part = bytes.subarray(offset, offset + CHUNK);
      let binary = "";
      for (let i = 0; i < part.length; i += 1) binary += String.fromCharCode(part[i]);
      await request<{ ok: boolean; idx: number }>("/me/photos/chunk", {
        method: "POST",
        body: { upload_id: uploadId, idx, content_type: contentType, data: btoa(binary) },
      });
    }
    return request<{ profile: Profile }>("/me/photos/finalize", {
      method: "POST",
      body: { upload_id: uploadId },
    });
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

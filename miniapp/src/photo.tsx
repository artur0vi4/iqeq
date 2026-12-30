import { useEffect, useState } from "react";
import { fetchWithRetry } from "./api";

// Фото отдаётся API кусками по 15 КБ (крупные ответы с зарубежных хостингов в РФ тормозят),
// клиент склеивает куски в Blob и показывает через blob:-ссылку.
const CHUNK = 15000;
const cache = new Map<string, Promise<string>>();

async function loadChunked(url: string): Promise<string> {
  const sep = url.includes("?") ? "&" : "?";
  const first = await fetchWithRetry(`${url}${sep}offset=0&limit=${CHUNK}`);
  if (!first.ok) throw new Error(`photo ${first.status}`);
  const type = first.headers.get("content-type") || "image/jpeg";
  const total = Number(first.headers.get("x-photo-size") || 0);
  const firstBuf = await first.arrayBuffer();
  if (!total || firstBuf.byteLength >= total) {
    return URL.createObjectURL(new Blob([firstBuf], { type }));
  }
  const count = Math.ceil(total / CHUNK);
  const parts: ArrayBuffer[] = [firstBuf];
  const rest = await Promise.all(
    Array.from({ length: count - 1 }, async (_, i) => {
      const offset = (i + 1) * CHUNK;
      const expected = Math.min(CHUNK, total - offset);
      const res = await fetchWithRetry(`${url}${sep}offset=${offset}&limit=${CHUNK}`);
      if (!res.ok) throw new Error(`photo ${res.status}`);
      const buf = await res.arrayBuffer();
      // сеть может обрезать ответ — короткий кусок считаем ошибкой, чтобы перезагрузить фото
      if (buf.byteLength !== expected) throw new Error(`photo chunk ${i + 1} short`);
      return buf;
    }),
  );
  parts.push(...rest);
  const size = parts.reduce((sum, part) => sum + part.byteLength, 0);
  if (size !== total) throw new Error("photo size mismatch");
  return URL.createObjectURL(new Blob(parts, { type }));
}

export function loadPhoto(url: string): Promise<string> {
  if (!url.includes("/api/photos/")) return Promise.resolve(url);
  let pending = cache.get(url);
  if (!pending) {
    pending = (async () => {
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          return await loadChunked(url);
        } catch (error) {
          lastError = error;
          await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)));
        }
      }
      throw lastError instanceof Error ? lastError : new Error("photo failed");
    })().catch((e) => {
      cache.delete(url);
      throw e;
    });
    cache.set(url, pending);
  }
  return pending;
}

export function usePhotoSrc(url: string | null | undefined): string | null {
  const [src, setSrc] = useState<string | null>(
    url && !url.includes("/api/photos/") ? url : null,
  );

  useEffect(() => {
    let alive = true;
    if (!url) {
      setSrc(null);
      return;
    }
    if (!url.includes("/api/photos/")) {
      setSrc(url);
      return;
    }
    setSrc(null);
    loadPhoto(url)
      .then((resolved) => {
        if (alive) setSrc(resolved);
      })
      .catch(() => {
        if (alive) setSrc(url);
      });
    return () => {
      alive = false;
    };
  }, [url]);

  return src;
}

interface PhotoImgProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
}

export function PhotoImg({ src, alt, className, loading }: PhotoImgProps) {
  const resolved = usePhotoSrc(src);
  if (!resolved) return null;
  return <img src={resolved} alt={alt} className={className} loading={loading} />;
}

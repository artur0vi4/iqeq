"""Собирает vercel/api/iqeq.ts из netlify/functions/iqeq.ts.

Логика одна; отличия только в обвязке:
  * Vercel Edge: apiBase берёт origin запроса (или PUBLIC_BASE_URL), т.к. функция ловит /api/* через rewrite;
  * нормализация пути: /fn/... и /api/telegram/... -> /telegram/...;
  * экспорт: config runtime=edge + default handleRequest.
"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "netlify" / "functions" / "iqeq.ts"
DST = ROOT / "vercel" / "api" / "iqeq.ts"


def main() -> None:
    s = SRC.read_text(encoding="utf-8")

    s = s.replace(
        "// IQEQ backend для Netlify Functions (Node 18+, Web API).",
        "// IQEQ backend для Vercel Edge Function (Web API).\n"
        "// Файл сгенерирован из netlify/functions/iqeq.ts: scripts/build_vercel_fn.py",
        1,
    )

    start = s.index("function apiBase(req: Request): string {")
    end = s.index("async function photoUrl", start)
    new_base = '''function apiBase(req: Request): string {
  const configured = (process.env["PUBLIC_BASE_URL"] ?? "").replace(/\\/+$/, "");
  if (configured) return configured;
  const u = new URL(req.url);
  return u.origin;
}

'''
    s = s[:start] + new_base + s[end:]

    old_path = '''    let path = url.pathname;
    const marker = "/iqeq";
    const idx = path.indexOf(marker);
    if (idx >= 0) path = path.slice(idx + marker.length) || "/";
    const db = dbClient();'''
    new_path = '''    let path = url.pathname;
    if (path.startsWith("/fn/")) path = path.slice(3);
    if (path.startsWith("/api/telegram/")) path = path.slice(4);
    const marker = "/iqeq";
    const idx = path.indexOf(marker);
    if (idx >= 0) path = path.slice(idx + marker.length) || "/";
    const db = dbClient();'''
    assert old_path in s, "path normalization block not found"
    s = s.replace(old_path, new_path, 1)

    assert "export default handleRequest;" in s, "export not found"
    s = s.replace(
        "export default handleRequest;",
        'export const config = { runtime: "edge" };\n\nexport default handleRequest;',
        1,
    )

    DST.parent.mkdir(parents=True, exist_ok=True)
    DST.write_text(s, encoding="utf-8")
    print(f"written {DST.relative_to(ROOT)} ({len(s)} chars)")


if __name__ == "__main__":
    main()

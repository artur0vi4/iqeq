/** URL файла из public/ с учётом base пути (для GitHub Pages: /iqeq/app/). */
export function asset(name: string): string {
  const base = import.meta.env.BASE_URL || "/";
  return `${base.replace(/\/+$/, "")}/${name.replace(/^\/+/, "")}`;
}

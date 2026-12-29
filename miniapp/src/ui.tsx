import type { ReactNode } from "react";
import type { Meta } from "./types";

export function formatDistance(km: number | null): string | null {
  if (km === null) return null;
  if (km < 1) return "меньше 1 км";
  if (km < 100) return `~${Math.round(km)} км`;
  return `~${Math.round(km / 10) * 10} км`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "?";
}

export function Avatar({ name, size = 56 }: { name: string; size?: number }) {
  return (
    <div
      className="avatar"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {initials(name)}
    </div>
  );
}

export function LevelBadge({
  kind,
  level,
  verified,
  meta,
}: {
  kind: "iq" | "eq";
  level: number;
  verified: boolean;
  meta: Meta;
}) {
  const labels = kind === "iq" ? meta.iq_levels : meta.eq_levels;
  return (
    <span className={`badge badge-${kind}`}>
      {kind === "iq" ? "IQ" : "EQ"} {labels[String(level)]}
      {verified ? " ✓" : ""}
    </span>
  );
}

export function ChipButton({
  children,
  active,
  disabled,
  onClick,
}: {
  children: ReactNode;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`chip ${active ? "chip-active" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Loader({ label }: { label: string }) {
  return (
    <div className="loader">
      <span className="loader-dot" />
      <span>{label}</span>
    </div>
  );
}

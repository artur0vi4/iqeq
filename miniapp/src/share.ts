export const BOT_LINK = "https://t.me/iqeqmarkbot";

const SHARE_TEXT =
  "IQ&EQ — знакомства по уму и эмпатии. Полностью бесплатно, без случайных чатов. Попробуй 👇";

/** Ссылка на нативное окно «Поделиться» в Telegram. */
export function shareUrl(): string {
  return `https://t.me/share/url?url=${encodeURIComponent(BOT_LINK)}&text=${encodeURIComponent(SHARE_TEXT)}`;
}

/** Поделиться результатом теста IQ/EQ (вирусный крючок для друзей). */
export function resultShareUrl(kind: "iq" | "eq", label: string): string {
  const score = kind === "iq" ? `Мой IQ: ${label}` : `Мой EQ: ${label}`;
  const text = `${score}. А у тебя? IQ&EQ — бесплатные знакомства по уму и эмпатии. Попробуй 👇`;
  return `https://t.me/share/url?url=${encodeURIComponent(BOT_LINK)}&text=${encodeURIComponent(text)}`;
}

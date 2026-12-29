export const BOT_LINK = "https://t.me/iqeqmarkbot";

const SHARE_TEXT =
  "IQ&EQ — знакомства по уму и эмпатии. Полностью бесплатно, без случайных чатов. Попробуй 👇";

/** Ссылка на нативное окно «Поделиться» в Telegram. */
export function shareUrl(): string {
  return `https://t.me/share/url?url=${encodeURIComponent(BOT_LINK)}&text=${encodeURIComponent(SHARE_TEXT)}`;
}

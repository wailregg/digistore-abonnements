import type { Prices } from "./types";

/** What he can sell. Another name can be typed in the sale form. */
export const PRODUCTS = [
  "Netflix",
  "Shahid VIP",
  "Disney+",
  "HBO Max",
  "Crunchyroll",
  "Paramount+",
  "Prime Video",
  "Spotify",
  "YouTube Premium",
  "Telegram Premium",
  "Claude Pro",
  "ChatGPT Plus",
  "Chess.com",
  "Google Gemini",
  "Perplexity Pro",
  "CapCut Pro",
  "Canva Pro",
  "Xbox Game Pass",
  "ElevenLabs",
  "Lovable Pro",
] as const;

export const TINT: Record<string, string> = {
  Netflix: "var(--coral)",
  "Shahid VIP": "var(--mint)",
  "Disney+": "var(--sky)",
  "HBO Max": "var(--lilac)",
  Crunchyroll: "var(--yellow)",
  "Paramount+": "var(--sky)",
  "Prime Video": "var(--sky)",
  Spotify: "var(--mint)",
  "YouTube Premium": "var(--coral)",
  "Telegram Premium": "var(--sky)",
  "Claude Pro": "var(--yellow)",
  "ChatGPT Plus": "var(--mint)",
  "Chess.com": "var(--mint)",
  "Google Gemini": "var(--sky)",
  "Perplexity Pro": "var(--lilac)",
  "CapCut Pro": "var(--white)",
  "Canva Pro": "var(--lilac)",
  "Xbox Game Pass": "var(--mint)",
  ElevenLabs: "var(--white)",
  "Lovable Pro": "var(--coral)",
};

/** Prices shown on digistores.online on 22/12/2026. He changes them in the settings. */
export const DEFAULT_PRICES: Prices = {
  Netflix: { "1": 650, "3": 3200, "6": 7200, "12": 9800 },
  "Shahid VIP": { "1": 1900, "3": 3000, "6": 5800, "12": 12000 },
  "Disney+": { "1": 1900, "3": 3000, "6": 6000, "12": 11000 },
  "HBO Max": { "1": 1400, "3": 3200, "6": 6500, "12": 9900 },
  Crunchyroll: { "1": 1200, "3": 2100, "12": 8700 },
  "Paramount+": { "1": 500, "3": 700 },
  "Prime Video": { "1": 900, "3": 1900, "12": 5000 },
  Spotify: { "1": 2000, "3": 4800 },
  "YouTube Premium": { "1": 1700, "3": 2600, "12": 3900 },
  "Telegram Premium": { "1": 2100, "3": 4800 },
  "Claude Pro": { "1": 7200, "3": 17600 },
  "ChatGPT Plus": { "1": 1200, "3": 2200 },
  "Chess.com": { "1": 1200 },
  "Google Gemini": { "1": 600, "3": 1000 },
  "Perplexity Pro": { "1": 300, "3": 500 },
  "CapCut Pro": { "1": 900, "3": 2500 },
  "Canva Pro": { "1": 400, "3": 700, "6": 1000, "12": 1200 },
  "Xbox Game Pass": { "1": 1900, "3": 3000, "6": 5000, "12": 8700 },
  ElevenLabs: { "1": 3200, "3": 6800 },
  "Lovable Pro": { "1": 2500, "12": 5000 },
};

/** How clients and the website write each product. */
const ALIASES: [RegExp, string][] = [
  [/net\s*fli?x|نت?فلي?كس|نيتفليكس|نتفلكس/i, "Netflix"],
  [/shahid|chahid|شاهد/i, "Shahid VIP"],
  [/disney|ديزني/i, "Disney+"],
  [/\bhbo\b/i, "HBO Max"],
  [/crunchy\s*roll|كرانشي/i, "Crunchyroll"],
  [/paramount|باراماونت/i, "Paramount+"],
  [/prime\s*vid[eé]o|amazon\s*prime|برايم/i, "Prime Video"],
  [/spotify|سبوتيفاي/i, "Spotify"],
  [/you\s*tube|يوتيوب/i, "YouTube Premium"],
  [/telegram|تي?ليغرام|تلغرام/i, "Telegram Premium"],
  [/claude\s*pro|كلود برو/i, "Claude Pro"],
  [/chat\s*gpt|gpt\s*plus/i, "ChatGPT Plus"],
  [/chess/i, "Chess.com"],
  [/gemini|جيميناي/i, "Google Gemini"],
  [/perplexity/i, "Perplexity Pro"],
  [/cap\s*cut|كابكات/i, "CapCut Pro"],
  [/canva|كانفا/i, "Canva Pro"],
  [/xbox|game\s*pass/i, "Xbox Game Pass"],
  [/eleven\s*labs/i, "ElevenLabs"],
  [/lovable/i, "Lovable Pro"],
];

/** The products named in a text, in their order. */
export function productsIn(text: string): string[] {
  return ALIASES.map(([re, product]) => ({ at: text.search(re), product }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.product);
}

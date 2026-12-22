// Reads what he copies from WhatsApp: a client's order, a phone number, or the message with the account he sent.
import { productsIn } from "./catalog";
import { normPhone } from "./phone";
import type { Account } from "./types";

export type Pasted = {
  phone: string;
  email: string;
  password: string;
  profile: number | null;
  product: string | null;
  months: number | null;
  price: number | null;
  /** Other products in the same message: each one is its own sale. */
  others: string[];
  /** The account with this e-mail, when it is already in the app. */
  account: Account | undefined;
};

const PHONE = /(?<![\d+])(?:(?:\+|00)?\s*213[\s.-]*0?|0)[5-7](?:[\s.-]*\d){8}(?!\d)/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const HANDLE = /(?<![\w.@+-])@[A-Za-z0-9_][\w.]{2,}/;
const PROFILE = /(?:prof\w*|بروفا?يل)\s*(?:n°|num|:|#|-)?\s*(\d{1,2})(?!\d)/gi;
const PASSWORD = /(?:pass\s*word|mot\s*de\s*passe?|mode?\s*de\s*passe|motpess|mdp|كلمة السر)\s*[:=–-]*\s*(\S+)/i;
const PRICE = /(?<![\d@])(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d{2,6})\s*(?:da\b|dzd\b|dinars?\b|دج|د\.ج|دينار)/gi;

/** Arabic digits as 0-9. */
function latin(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function monthsIn(t: string): number | null {
  const n = t.match(/(?<!\d)(\d{1,2})\s*(?:mois?\b|moins\b|months?\b|mounths?\b|أشهر|اشهر|شهور|شهر)/i);
  if (n) {
    const m = Number(n[1]);
    return m >= 1 && m <= 24 ? m : null;
  }
  if (/شهرين|deux mois/i.test(t)) return 2;
  if (/(?<!\d)1\s*an\b|\bun an\b|\b1\s*year\b|(?:^|[\s—–-])(?:عام|سنة)(?=$|[\s—–-])/i.test(t)) return 12;
  if (/(?:^|[\s—–-])شهر(?=$|[\s—–×-])/.test(t)) return 1;
  return null;
}

export function parsePaste(input: string, accounts: Account[]): Pasted {
  const t = latin(input).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  const email = t.match(EMAIL)?.[0].replace(/\.$/, "") ?? "";
  const rest = email ? t.split(email).join(" ") : t;
  const phone = rest.match(PHONE)?.[0] ?? rest.match(HANDLE)?.[0] ?? "";
  const account = email
    ? accounts.filter((a) => a.email.trim().toLowerCase() === email.toLowerCase()).sort((a, b) => Number(a.archived) - Number(b.archived))[0]
    : undefined;

  let profile: number | null = null;
  for (const m of rest.matchAll(PROFILE)) {
    // "Code de profile 5" is the code, not the profile.
    if (/code\s*(?:de|du)?\s*$/i.test(rest.slice(0, m.index))) continue;
    const n = Number(m[1]);
    if (n >= 1 && n <= 20) {
      profile = n;
      break;
    }
  }
  // He also sends the e-mail and, on the next line, the password alone.
  const after = email ? t.slice(t.indexOf(email) + email.length).split("\n").map((l) => l.trim()).filter(Boolean)[0] ?? "" : "";
  const bare = /^\S{4,40}$/.test(after) && !PHONE.test(after) && !/^prof/i.test(after) ? after : "";
  const [product = null, ...others] = productsIn(rest);
  // In an order of several products, only the line of the first one counts, not the total.
  const line = others.length ? rest.split("\n").find((l) => productsIn(l)[0] === product) ?? rest : rest;
  const prices = [...line.matchAll(PRICE)].map((m) => Number(m[1].replace(/\D/g, ""))).filter((n) => n > 0);

  return {
    phone: phone ? normPhone(phone) : "",
    email,
    password: rest.match(PASSWORD)?.[1] ?? bare,
    profile,
    product: account?.product ?? product,
    months: monthsIn(line),
    // An order ends with its total.
    price: prices.length ? prices[prices.length - 1] : null,
    others: account ? [] : others,
    account,
  };
}

export function pasteIsEmpty(p: Pasted): boolean {
  return !p.phone && !p.email && !p.product && p.months == null && p.price == null && p.profile == null;
}

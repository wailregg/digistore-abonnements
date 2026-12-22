import type { Account, Client, Data, Settings, Sub, TemplateKey } from "./types";
import { addDays, diffDays, fmtShort } from "./dates";
import { DEFAULT_PRICES, PRODUCTS as ALL_PRODUCTS } from "./catalog";

export { PRODUCTS, TINT } from "./catalog";

export const PAY_METHODS = ["BaridiMob", "CCP", "RedotPay", "Binance"];
export const SOURCES = ["Instagram", "TikTok", "الموقع", "صاحبو", "آخر"];

export const DEFAULT_SETTINGS: Settings = {
  default_device_limit: 5,
  prices: DEFAULT_PRICES,
  remind_before: 0,
  templates: {
    // The way he has always sent an account: the e-mail, the profile and its code.
    welcome: "{الإيميل}\n\nPassword : {كلمة السر}\n\nProfile {البروفايل}\n\nCode de profile {الكود}",
    renew: "السلام عليكم {الاسم}، اشتراك {الاشتراك} تاعك يكمّل نهار {النهاية}. تحب نجددهولك؟ DigiStore",
    renewed: "يعطيك الصحة {الاسم}، اشتراك {الاشتراك} تاعك تجدّد. يكمّل نهار {النهاية}. DigiStore",
    ended: "السلام عليكم {الاسم}، اشتراك {الاشتراك} تاعك كمّل نهار {النهاية}. إذا تحب ترجعو، نجددهولك اليوم. DigiStore",
    move: "السلام عليكم {الاسم}، بدّلناك لحساب جديد. الاشتراك تاعك ما تبدّل فيه والو، يكمّل نهار {النهاية}.\n\n{الإيميل}\n\nPassword : {كلمة السر}\n\nProfile {البروفايل}\n\nCode de profile {الكود}",
    pay: "السلام عليكم {الاسم}، مازال خلاص {الاشتراك} ما وصلنيش. تقدر تبعثو بـ BaridiMob ولا CCP. يعطيك الصحة. DigiStore",
    down: "السلام عليكم {الاسم}، كاين مشكل صغير في حساب {الاشتراك}. راني نصلّح فيه ويرجع في دقايق. سمحلي على الإزعاج. DigiStore",
  },
};

export const TEMPLATE_INFO: { key: TemplateKey; title: string; hint: string }[] = [
  { key: "welcome", title: "التسليم (الإيميل والبروفايل)", hint: "بعد البيع" },
  { key: "renew", title: "تذكير التجديد", hint: "نهار النهاية" },
  { key: "renewed", title: "تجدّد الاشتراك", hint: "بعد ما يخلّص" },
  { key: "ended", title: "كمّل وما جدّدش", hint: "بعد النهاية" },
  { key: "move", title: "تبديل الحساب", hint: "كل 30 يوم" },
  { key: "pay", title: "تذكير بالخلاص", hint: "ما خلّصش" },
  { key: "down", title: "الحساب طاح", hint: "لكل زبائن الحساب" },
];

export type Tone = "today" | "soon" | "ok" | "gone";

export const TONE_BG: Record<Tone, string> = {
  today: "var(--coral)",
  soon: "var(--yellow)",
  ok: "var(--mint)",
  gone: "var(--ink)",
};

export function toneOf(days: number): Tone {
  if (days < 0) return "gone";
  if (days === 0) return "today";
  if (days <= 7) return "soon";
  return "ok";
}

export function daysLeft(s: Sub, now: string): number {
  return diffDays(now, s.end_date);
}

/**
 * Which sale replaced which older one: Map<old id, new id>. A client can hold several profiles of
 * the same product at once, so one sale replaces at most ONE older sale of the same client and product:
 * - first, the one it was made from with the renew button (see renewalId);
 * - then the one in the same account and profile (a renewal or an edit of that slot);
 * - otherwise the one that had already ended, the most recent end first (a renewal in another slot).
 * Renewing one profile therefore never hides the client's other profiles.
 */
export function replacements(subs: Sub[]): Map<string, string> {
  const groups = new Map<string, Sub[]>();
  for (const s of subs) {
    const k = s.client_id + "|" + s.product;
    const g = groups.get(k);
    if (g) g.push(s);
    else groups.set(k, [s]);
  }
  const out = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date) || a.created_at.localeCompare(b.created_at));
    let open: Sub[] = [];
    const take = (old: Sub, by: Sub) => {
      out.set(old.id, by.id);
      open = open.filter((s) => s !== old);
      open.push(by);
    };
    for (let i = 0; i < g.length; ) {
      // Sales of the same day together: those that keep their slot choose first.
      let j = i;
      while (j < g.length && g[j].start_date === g[i].start_date) j++;
      const rest: Sub[] = [];
      for (const t of g.slice(i, j)) {
        const old = open.find((s) => renewalId(s.id) === t.id);
        if (old) take(old, t);
        else rest.push(t);
      }
      for (const t of rest.splice(0)) {
        const old = open.find((s) => sameSlot(s, t));
        if (old) take(old, t);
        else rest.push(t);
      }
      for (const t of rest) {
        // Looked up again: two sales of the same day can sit in the same slot.
        const old = open.find((s) => sameSlot(s, t)) ?? open.filter((s) => s.end_date <= t.start_date).sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
        if (old) take(old, t);
        else open.push(t);
      }
      i = j;
    }
  }
  return out;
}

/**
 * The id given to the renewal of a sale: the old id plus one. It keeps the link between the two without
 * a column in the database, so renewing profile 2 closes profile 2 even when all profiles end the same day.
 */
export function renewalId(id: string): string | null {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id)) return null;
  return ((parseInt(id.slice(0, 8), 16) + 1) >>> 0).toString(16).padStart(8, "0") + id.slice(8);
}

/** Same account and profile. Sales with no account only count as one when the second starts in the first one's last week. */
function sameSlot(old: Sub, t: Sub): boolean {
  if (!old.account_id && !old.profile && !t.account_id && !t.profile) return diffDays(t.start_date, old.end_date) <= 7;
  return (old.account_id ?? "") === (t.account_id ?? "") && (old.profile ?? 0) === (t.profile ?? 0);
}

/** The sales that nothing replaced: one per profile the client holds (or held last). */
export function currentSubs(subs: Sub[]): Sub[] {
  const gone = replacements(subs);
  return subs.filter((s) => !gone.has(s.id));
}

export function isActive(s: Sub, now: string): boolean {
  return s.end_date >= now;
}

export function accountLabel(a: Account | undefined): string {
  return a ? a.label : "";
}

export function subWhere(s: Sub, accounts: Map<string, Account>): string {
  const a = s.account_id ? accounts.get(s.account_id) : undefined;
  const parts: string[] = [];
  if (a) parts.push(a.label);
  if (s.profile) parts.push(`بروفايل ${s.profile}`);
  return parts.join(" · ");
}

/** Default length of an account at the supplier. Netflix accounts last exactly 30 days. */
export const ACCOUNT_DAYS = 30;

/** End of an account at the supplier: activation day + its length. */
export function accountEnd(activated: string | null, days: number): string | null {
  return activated ? addDays(activated, days > 0 ? days : ACCOUNT_DAYS) : null;
}

export type AccountLife = { start: string | null; end: string; total: number; left: number; passed: number };

/** How much is left of an account at the supplier, or null when no date was entered. */
export function accountLife(a: Pick<Account, "activated_on" | "days" | "supplier_end">, now: string): AccountLife | null {
  const total = a.days > 0 ? a.days : ACCOUNT_DAYS;
  const end = a.activated_on ? accountEnd(a.activated_on, total) : a.supplier_end;
  if (!end) return null;
  const left = diffDays(now, end);
  return { start: a.activated_on, end, total, left, passed: Math.min(total, Math.max(0, total - left)) };
}

/** The account is over at the supplier: nobody should be put in it. */
export function accountEnded(a: Pick<Account, "activated_on" | "days" | "supplier_end">, now: string): boolean {
  const life = accountLife(a, now);
  return !!life && life.left < 0;
}

export function devicesUsed(accountId: string, current: Sub[], now: string): number {
  return current.filter((s) => s.account_id === accountId && isActive(s, now)).reduce((n, s) => n + s.devices, 0);
}

export function profileUse(account: Account, current: Sub[], now: string): Map<number, Sub[]> {
  const m = new Map<number, Sub[]>();
  for (let p = 1; p <= account.profiles; p++) m.set(p, []);
  for (const s of current) {
    if (s.account_id !== account.id || !isActive(s, now)) continue;
    const p = s.profile ?? 0;
    if (!m.has(p)) m.set(p, []);
    m.get(p)!.push(s);
  }
  return m;
}

/**
 * Empty profiles, in the accounts that last the longest first. Accounts that are over at the supplier
 * are left out; ended = true returns only those.
 */
export function freeSlots(product: string, data: Data, now: string, excludeAccount?: string | null, ended = false) {
  const current = currentSubs(data.subs);
  const out: { account: Account; profile: number }[] = [];
  const left = (a: Account) => accountLife(a, now)?.left ?? -1;
  const accounts = data.accounts
    .filter((a) => a.product === product && !a.archived && a.id !== excludeAccount && accountEnded(a, now) === ended)
    .sort((a, b) => left(b) - left(a) || a.label.localeCompare(b.label, "ar", { numeric: true }));
  for (const a of accounts) {
    if (devicesUsed(a.id, current, now) >= a.device_limit) continue;
    const use = profileUse(a, current, now);
    for (let p = 1; p <= a.profiles; p++) if ((use.get(p) ?? []).length === 0) out.push({ account: a, profile: p });
  }
  return out;
}

/** Multi-month clients on a shared account change account every 30 days, counted from their last change. */
export function moveDue(s: Sub, now: string): { due: string; month: number } | null {
  if (s.months <= 1 || !s.account_id || now >= s.end_date) return null;
  const k = Math.floor(diffDays(s.start_date, now) / 30);
  const due = s.last_move ? addDays(s.last_move, 30) : addDays(s.start_date, 30 * k);
  if ((!s.last_move && k < 1) || due > now || due >= s.end_date) return null;
  return { due, month: Math.min(s.months, k + 1) };
}

/** Day of the next change: a late one first, otherwise the coming one. */
export function nextMove(s: Sub, now: string): string | null {
  if (s.months <= 1 || !s.account_id) return null;
  const late = moveDue(s, now);
  if (late) return late.due;
  const k = Math.floor(Math.max(0, diffDays(s.start_date, now)) / 30) + 1;
  const next = s.last_move ? addDays(s.last_move, 30) : addDays(s.start_date, 30 * k);
  return next < s.end_date ? next : null;
}

/** How many times the client came back: four profiles bought or renewed on one day count once. */
export function renewalCount(clientId: string, subs: Sub[]): number {
  const own = subs.filter((s) => s.client_id === clientId);
  const byId = new Map(own.map((s) => [s.id, s]));
  const days = new Set<string>();
  for (const [oldId, newId] of replacements(own)) {
    const day = byId.get(newId)!.start_date;
    if (day > byId.get(oldId)!.start_date) days.add(day);
  }
  return days.size;
}

export function clientName(c: Client | undefined): string {
  if (!c) return "؟";
  return c.name || (c.phone ? c.phone : "بلا اسم");
}

export function initial(c: Client | undefined): string {
  if (!c || !c.name) return "؟";
  return c.name.trim().charAt(0).toUpperCase();
}

export type MessageVars = {
  name?: string;
  product?: string;
  end?: string;
  email?: string;
  password?: string;
  profile?: string | number | null;
  code?: string;
};

/**
 * Fills a message. A line that only talks about the account (e-mail, password, profile, code) disappears
 * when none of it is known, so a Netflix message has no empty "Password" line.
 */
export function fillTemplate(tpl: string, v: MessageVars): string {
  const profile = v.profile != null && v.profile !== "" ? String(v.profile) : "";
  const account: Record<string, string> = {
    "{الإيميل}": v.email || "",
    "{كلمة السر}": v.password || "",
    "{البروفايل}": profile,
    "{الكود}": v.code || "",
  };
  const several = tpl.includes("\n");
  return tpl
    .split("\n")
    .filter((line) => {
      const used = Object.keys(account).filter((k) => line.includes(k));
      return !several || used.length === 0 || used.some((k) => account[k]);
    })
    .map((line) => {
      let out = line
        .replace(/\s?\{الاسم\}/g, v.name ? " " + v.name : "")
        .replace(/\{الاشتراك\}/g, v.product ?? "")
        .replace(/\{النهاية\}/g, v.end ? fmtShort(v.end) : "");
      for (const k of Object.keys(account)) out = out.split(k).join(account[k] || "…");
      return out.replace(/ ،/g, "،");
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The code he gives to every profile: 1111 for profile 1, 5555 for profile 5. */
export function profileCode(profile: number | null | undefined): string {
  return profile && profile >= 1 && profile <= 9 ? String(profile).repeat(4) : "";
}

/** A ready message about a sale: who, what, until when, and where he is. */
export function subMessage(
  key: TemplateKey,
  settings: Settings,
  o: { client?: Client; name?: string; product: string; end?: string; account?: Account; profile?: number | null },
): string {
  const tpl = settings.templates[key];
  // In an account with several profiles the client gets a profile, not the password, unless he wrote it in his own text.
  const hide = !!o.account && o.account.profiles > 1 && tpl === DEFAULT_SETTINGS.templates[key];
  return fillTemplate(tpl, {
    name: o.name ?? o.client?.name,
    product: o.product,
    end: o.end,
    email: o.account?.email,
    password: hide ? "" : o.account?.password,
    profile: o.profile,
    code: profileCode(o.profile),
  });
}

/** Usual price of a sale, or null when the list has none. */
export function listPrice(settings: Settings, product: string, months: number, devices = 1): number | null {
  if (devices !== 1) return null;
  return settings.prices[product]?.[String(months)] ?? null;
}

/** Sales still followed: the current ones he did not close. */
export function openSubs(subs: Sub[]): Sub[] {
  return currentSubs(subs).filter((s) => !s.closed_on);
}

/** Products in use, the most sold first, then the rest of the list. */
export function productsOf(data: Pick<Data, "subs" | "accounts">): { used: string[]; rest: string[] } {
  const n = new Map<string, number>();
  for (const a of data.accounts) if (!a.archived) n.set(a.product, n.get(a.product) ?? 0);
  for (const s of data.subs) n.set(s.product, (n.get(s.product) ?? 0) + 1);
  const used = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
  return { used, rest: ALL_PRODUCTS.filter((p) => !n.has(p)) };
}

/** "حساب 12" after "حساب 11", even when older ones were deleted. */
export function nextLabel(accounts: Account[], product: string): string {
  const n = accounts.filter((a) => a.product === product).map((a) => Number(a.label.match(/\d+/)?.[0] ?? 0));
  return `حساب ${Math.max(0, ...n) + 1}`;
}

/** Profiles and device limit of a new account: like the last one of the same product. */
export function newAccountShape(data: Data, product: string): { profiles: number; device_limit: number } {
  const last = data.accounts.filter((a) => a.product === product).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (product === "Netflix") return { profiles: last?.profiles ?? 5, device_limit: data.settings.default_device_limit };
  return last ? { profiles: last.profiles, device_limit: last.device_limit } : { profiles: 1, device_limit: 1 };
}

/** The space inside the number is U+00A0: with a normal one, Arabic text shows "14 500" as "500 14". */
export function money(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") + " دج";
}

/** "بيعة وحدة", "3 بيعات", "12 بيعة". */
export function count(n: number, one: string, few: string, many: string): string {
  return n === 1 ? one : n >= 2 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}

export function uid(): string {
  return crypto.randomUUID();
}

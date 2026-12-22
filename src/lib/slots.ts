// Where a client can be put: empty profiles first, then the least crowded shared ones.
import { daysLabel, fmtShort } from "./dates";
import { accountEnded, accountLife, clientName, currentSubs, devicesUsed, freeSlots, profileUse } from "./logic";
import type { Account, Client, Data, Sub } from "./types";

export type Place = { account_id: string; profile: number };

export type SlotOption = {
  account: Account;
  profile: number;
  people: Sub[];
  kind: "free" | "shared" | "ended";
  /** The account has no room left for another device. */
  full: boolean;
};

export function slotKey(accountId: string | null | undefined, profile: number | null | undefined): string {
  return accountId ? `${accountId}|${profile ?? ""}` : "";
}

/**
 * Every place in the accounts of a product. skipSub = the sale being moved or renewed (it does not count as a
 * neighbour), skipAccount = the account he is leaving, devices = how many he brings.
 */
export function slotOptions(product: string, data: Data, now: string, o: { skipSub?: string; skipAccount?: string | null; devices?: number } = {}): SlotOption[] {
  // Replaced sales are worked out first, so leaving one out never brings an older one back.
  const cur = currentSubs(data.subs).filter((s) => s.id !== o.skipSub);
  const view: Data = { ...data, subs: cur };
  const left = (a: Account) => accountLife(a, now)?.left ?? -1;
  const noRoom = (a: Account) => devicesUsed(a.id, cur, now) + (o.devices ?? 1) > a.device_limit;
  const free = freeSlots(product, view, now, o.skipAccount)
    .filter((f) => !noRoom(f.account))
    .map((f): SlotOption => ({ ...f, people: [], kind: "free", full: false }));
  const shared: SlotOption[] = [];
  for (const a of data.accounts) {
    if (a.product !== product || a.archived || a.id === o.skipAccount || accountEnded(a, now)) continue;
    const full = noRoom(a);
    const use = profileUse(a, cur, now);
    for (let p = 1; p <= a.profiles; p++) {
      const people = use.get(p) ?? [];
      if (people.length > 0 || full) shared.push({ account: a, profile: p, people, kind: people.length ? "shared" : "free", full });
    }
  }
  shared.sort((x, y) => Number(x.full) - Number(y.full) || x.people.length - y.people.length || left(y.account) - left(x.account) || x.profile - y.profile);
  const ended = freeSlots(product, view, now, o.skipAccount, true).map((f): SlotOption => ({ ...f, people: [], kind: "ended", full: false }));
  return [...free, ...shared, ...ended];
}

/**
 * The place to propose when he has not chosen: an empty profile, otherwise a shared one with room. An account
 * about to end only comes when there is nothing better, or he would have to move the client again this week.
 */
export function bestSlot(options: SlotOption[], now: string): SlotOption | undefined {
  const open = options.filter((s) => s.kind !== "ended" && !s.full);
  const lasts = open.filter((s) => (accountLife(s.account, now)?.left ?? 99) >= 5);
  const first = (list: SlotOption[]) => list.find((s) => s.kind === "free") ?? list[0];
  return first(lasts) ?? first(open);
}

export function slotText(s: SlotOption, clients: Map<string, Client>, now: string): string {
  const life = accountLife(s.account, now);
  const who = s.people.map((x) => clientName(clients.get(x.client_id))).join("، ");
  return [
    s.account.label,
    `بروفايل ${s.profile}`,
    who ? `مع ${who}` : "فارغ",
    life ? (life.left < 0 ? `كمّل ${fmtShort(life.end)}` : daysLabel(life.left)) : "",
    s.full ? "الحساب عامر" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A place for each of these sales, chosen one after the other so that two of them never get the same empty profile. */
export function planMoves(subs: Sub[], data: Data, now: string): Map<string, Place> {
  const out = new Map<string, Place>();
  let view = data;
  for (const s of subs) {
    const best = bestSlot(slotOptions(s.product, view, now, { skipSub: s.id, skipAccount: s.account_id, devices: s.devices }), now);
    if (!best) continue;
    const place = { account_id: best.account.id, profile: best.profile };
    out.set(s.id, place);
    view = { ...view, subs: view.subs.map((x) => (x.id === s.id ? { ...x, ...place } : x)) };
  }
  return out;
}

export type Capacity = { product: string; profiles: number; devices: number };

/** What can still be sold in the accounts he has: empty profiles that fit, and devices left in all. */
export function capacity(data: Data, now: string): Capacity[] {
  const cur = currentSubs(data.subs);
  const out = new Map<string, Capacity>();
  for (const a of data.accounts) {
    if (a.archived || accountEnded(a, now)) continue;
    const c = out.get(a.product) ?? { product: a.product, profiles: 0, devices: 0 };
    out.set(a.product, c);
    const room = Math.max(0, a.device_limit - devicesUsed(a.id, cur, now));
    const empty = [...profileUse(a, cur, now).entries()].filter(([p, l]) => p >= 1 && p <= a.profiles && l.length === 0).length;
    c.profiles += Math.min(empty, room);
    c.devices += room;
  }
  return [...out.values()].sort((a, b) => b.devices - a.devices);
}

/** Written in the sale's note each time he changes account, so the history stays readable. */
export function moveNote(old: string, account: Account, profile: number, now: string): string {
  const line = `تبدّل ${account.label.startsWith("حساب") ? "ل" + account.label : "لـ " + account.label} بروفايل ${profile} نهار ${fmtShort(now)}`;
  return old ? `${old} · ${line}` : line;
}

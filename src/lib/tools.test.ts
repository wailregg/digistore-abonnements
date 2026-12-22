import { describe, expect, test } from "bun:test";
import { parsePaste, pasteIsEmpty } from "./paste";
import { bestSlot, capacity, moveNote, planMoves, slotOptions } from "./slots";
import { groupChanges, planUndo } from "./history";
import { DEFAULT_SETTINGS, count, fillTemplate, listPrice, money, newAccountShape, nextLabel, openSubs, productsOf, profileCode, subMessage } from "./logic";
import type { Account, Change, Client, Data, Sub } from "./types";

const now = "2026-12-22";
const acc = (id: string, o: Partial<Account> = {}): Account => ({
  id, product: "Netflix", label: id, email: `${id}@example.com`, password: "", profiles: 5, device_limit: 8, activated_on: "2026-12-18", days: 30,
  supplier_end: null, note: "", archived: false, created_at: "2026-12-18", ...o,
});
const sub = (id: string, o: Partial<Sub> = {}): Sub => ({
  id, client_id: "c-" + id, product: "Netflix", months: 1, start_date: "2026-12-10", end_date: "2027-01-09", account_id: null, profile: null, devices: 1,
  price: null, paid: true, pay_method: "", last_move: null, note: "", created_at: "2026-12-10", ...o,
});
const client = (id: string): Client => ({ id, name: id, phone: "", source: "", note: "", created_at: "" });
const base = (o: Partial<Data> = {}): Data => ({ clients: [], accounts: [], subs: [], expenses: [], settings: DEFAULT_SETTINGS, ...o });

describe("pasting from WhatsApp", () => {
  test("an order sent from the website, French and Arabic", () => {
    const fr = parsePaste("Bonjour DigiStore, je souhaite commander Paramount+ — 3 mois — 700 DA. Merci de me confirmer le prix et de m'envoyer les informations de paiement.", []);
    expect([fr.product, fr.months, fr.price, fr.phone, fr.profile]).toEqual(["Paramount+", 3, 700, "", null]);
    const big = parsePaste("Bonjour DigiStore, je souhaite commander Shahid VIP — 1 an — 12\u202f000 DA.", []);
    expect([big.product, big.months, big.price]).toEqual(["Shahid VIP", 12, 12000]);
    const ar = parsePaste("السلام عليكم DigiStore، حاب نطلب Netflix — شهر — 650 دج. أكدولي السعر", []);
    expect([ar.product, ar.months, ar.price]).toEqual(["Netflix", 1, 650]);
  });
  test("a cart: the first product with its own price, the others are named", () => {
    const p = parsePaste("Bonjour DigiStore, je souhaite commander :\n\n• Netflix — 1 mois × 1 — 650 DA\n• Disney+ — 3 mois × 1 — 3 000 DA\n\nTotal affiché : 3 650 DA", []);
    expect([p.product, p.months, p.price, p.others]).toEqual(["Netflix", 1, 650, ["Disney+"]]);
  });
  test("the message with the account finds the account and the profile, not the code", () => {
    const a = acc("a4", { email: "Compte4@Example.com" });
    const p = parsePaste("compte4@example.com\n\nProfile 4\n\nCode de profile 4444", [a]);
    expect([p.account?.id, p.profile, p.product, p.password, p.price]).toEqual(["a4", 4, "Netflix", "", null]);
    const code = parsePaste("compte4@example.com\nCode de profile 3333\nProfile 3", [a]);
    expect(code.profile).toBe(3);
  });
  test("an unknown account with its password on the next line", () => {
    const p = parsePaste("nouveau@example.com\n\nprime123", []);
    expect([p.account, p.email, p.password]).toEqual([undefined, "nouveau@example.com", "prime123"]);
    expect(parsePaste("nouveau@example.com\n\nPassword : abc!9", []).password).toBe("abc!9");
  });
  test("phones in every form, handles, and nothing at all", () => {
    for (const t of ["+213 661 00 12 34", "0661001234", "00213661001234", "[22/12 14:03] +213 661 00 12 34: salam", "٠٦٦١٠٠١٢٣٤"]) expect(parsePaste(t, []).phone).toBe("0661001234");
    expect(parsePaste("@Nour.dz", []).phone).toBe("@nour.dz");
    expect(parsePaste("compte@example.com", []).phone).toBe("");
    expect(pasteIsEmpty(parsePaste("salam khoya labas", []))).toBe(true);
  });
});

describe("messages", () => {
  test("a Netflix delivery looks like the ones he writes, with no password", () => {
    const t = subMessage("welcome", DEFAULT_SETTINGS, { product: "Netflix", account: acc("n", { password: "secret" }), profile: 4 });
    expect(t).toBe("n@example.com\n\nProfile 4\n\nCode de profile 4444");
  });
  test("an account for one person comes with its password and no profile lines", () => {
    const t = subMessage("welcome", DEFAULT_SETTINGS, { product: "Prime Video", account: acc("p", { profiles: 1, password: "secret" }), profile: null });
    expect(t).toBe("p@example.com\n\nPassword : secret");
  });
  test("codes, and words with nothing to fill them", () => {
    expect([profileCode(1), profileCode(5), profileCode(null), profileCode(12)]).toEqual(["1111", "5555", "", ""]);
    expect(fillTemplate("x {الإيميل} y", {})).toBe("x … y");
  });
});

describe("places", () => {
  const over = acc("old", { activated_on: "2026-11-22" });
  test("moving three clients never gives the same empty profile twice", () => {
    const fresh = acc("new", { profiles: 2 });
    const s = [1, 2, 3].map((p) => sub("s" + p, { account_id: "old", profile: p }));
    const plan = planMoves(s, base({ accounts: [over, fresh], subs: s }), now);
    expect([...plan.values()].map((x) => x.account_id + x.profile)).toEqual(["new1", "new2", "new1"]);
  });
  test("no place in accounts that are full, over or hidden", () => {
    const full = acc("full", { profiles: 1, device_limit: 1 });
    const gone = acc("gone", { activated_on: "2026-11-01" });
    const hidden = acc("hidden", { archived: true });
    const s = [sub("x", { account_id: "old", profile: 1 }), sub("in", { account_id: "full", profile: 1 })];
    expect(planMoves([s[0]], base({ accounts: [over, full, gone, hidden], subs: s }), now).size).toBe(0);
  });
  test("a shared profile in a long account beats an empty one that ends tomorrow", () => {
    const short = acc("short", { activated_on: "2026-11-23" });
    const long = acc("long", { profiles: 1 });
    const s = [sub("in", { account_id: "long", profile: 1 })];
    const d = base({ accounts: [short, long], subs: s });
    expect(bestSlot(slotOptions("Netflix", d, now), now)?.account.id).toBe("long");
    expect(bestSlot(slotOptions("Netflix", { ...d, accounts: [short] }, now), now)?.account.id).toBe("short");
  });
  test("a client with two devices is not put where only one fits", () => {
    const one = acc("one", { device_limit: 1 });
    const two = acc("two", { device_limit: 2, activated_on: "2026-12-10" });
    const s = sub("x", { account_id: "old", profile: 1, devices: 2 });
    expect(planMoves([s], base({ accounts: [over, one, two], subs: [s] }), now).get("x")?.account_id).toBe("two");
    expect(planMoves([{ ...s, devices: 1 }], base({ accounts: [over, one, two], subs: [s] }), now).get("x")?.account_id).toBe("one");
  });
  test("what can be sold is limited by the devices left", () => {
    const a = acc("a", { device_limit: 3 });
    const s = [sub("1", { account_id: "a", profile: 1, devices: 2 })];
    expect(capacity(base({ accounts: [a, over], subs: s }), "2026-12-23")).toEqual([{ product: "Netflix", profiles: 1, devices: 1 }]);
  });
  test("the note keeps every change", () => {
    expect(moveNote("", acc("حساب 11"), 2, "2026-12-20")).toBe("تبدّل لحساب 11 بروفايل 2 نهار 20/12");
    expect(moveNote("قديم", acc("Famille"), 1, "2026-12-20")).toBe("قديم · تبدّل لـ Famille بروفايل 1 نهار 20/12");
  });
});

describe("prices, labels, follow-up", () => {
  test("usual price only for one device and a known length", () => {
    expect(listPrice(DEFAULT_SETTINGS, "Netflix", 1)).toBe(650);
    expect(listPrice(DEFAULT_SETTINGS, "Netflix", 1, 2)).toBeNull();
    expect(listPrice(DEFAULT_SETTINGS, "Duolingo", 1)).toBeNull();
  });
  test("an amount stays one number inside Arabic text", () => {
    expect(money(14500)).toBe("14\u00a0500 دج");
    expect(money(650)).toBe("650 دج");
    expect([1, 3, 12].map((n) => count(n, "بيعة وحدة", "بيعات", "بيعة"))).toEqual(["بيعة وحدة", "3 بيعات", "12 بيعة"]);
  });
  test("next account name and shape", () => {
    const d = base({ accounts: [acc("1", { label: "حساب 9" }), acc("2", { label: "حساب 11" }), acc("3", { product: "Prime Video", profiles: 1, device_limit: 1 })] });
    expect(nextLabel(d.accounts, "Netflix")).toBe("حساب 12");
    expect(nextLabel(d.accounts, "Disney+")).toBe("حساب 1");
    expect(newAccountShape(d, "Netflix")).toEqual({ profiles: 5, device_limit: DEFAULT_SETTINGS.default_device_limit });
    expect(newAccountShape(d, "Prime Video")).toEqual({ profiles: 1, device_limit: 1 });
  });
  test("a client who does not renew leaves the lists, nobody else does", () => {
    const old = sub("old", { client_id: "c", account_id: "a", profile: 1, start_date: "2026-10-01", end_date: "2026-10-31" });
    const last = sub("last", { client_id: "c", account_id: "a", profile: 1, start_date: "2026-10-31", end_date: "2026-11-30", closed_on: "2026-12-01" });
    expect(openSubs([old, last, sub("other")]).map((s) => s.id)).toEqual(["other"]);
  });
  test("products he sells come first, even one that is not in the list", () => {
    const { used, rest } = productsOf({ accounts: [], subs: [sub("1", { product: "Duolingo" }), sub("2"), sub("3")] });
    expect(used).toEqual(["Netflix", "Duolingo"]);
    expect(rest).not.toContain("Netflix");
    expect(rest).toContain("Prime Video");
  });
});

describe("undo", () => {
  const ch = (id: number, o: Partial<Change>): Change => ({ id, at: "t1", tbl: "subscriptions", op: "UPDATE", row_id: "s", old: null, new: null, ...o });
  test("a deleted client comes back with his sales, client first", () => {
    const s = sub("s", { client_id: "c" });
    const g = groupChanges([ch(2, { op: "DELETE", old: s as never }), ch(1, { tbl: "clients", op: "DELETE", row_id: "c", old: client("c") as never })]);
    expect(g).toHaveLength(1);
    const plan = planUndo(g[0], base());
    expect(plan.insert.map((x) => x.table)).toEqual(["clients", "subscriptions"]);
    expect(planUndo(g[0], base({ clients: [client("c")], subs: [s] })).insert).toEqual([]);
  });
  test("a deleted account comes back and its clients return to their profile", () => {
    const a = acc("a");
    const before = sub("s", { account_id: "a", profile: 2 });
    const after = { ...before, account_id: null };
    const g = groupChanges([ch(2, { old: before as never, new: after as never }), ch(1, { tbl: "accounts", op: "DELETE", row_id: "a", old: a as never })])[0];
    const plan = planUndo(g, base({ subs: [after] }));
    expect(plan.insert.map((x) => x.row.id)).toEqual(["a"]);
    expect(plan.update).toEqual([{ table: "subscriptions", id: "s", patch: { account_id: "a" } }]);
  });
  test("a field changed again since then is left alone", () => {
    const a = sub("s", { price: 650, note: "a" });
    const b = { ...a, price: 700, note: "b" };
    const g = groupChanges([ch(1, { old: a as never, new: b as never })])[0];
    expect(planUndo(g, base({ subs: [{ ...b, price: 800 }] })).update).toEqual([{ table: "subscriptions", id: "s", patch: { note: "a" } }]);
  });
  test("a sale whose client is gone cannot come back alone", () => {
    const g = groupChanges([ch(1, { op: "DELETE", old: sub("s") as never })])[0];
    expect(planUndo(g, base()).insert).toEqual([]);
  });
});

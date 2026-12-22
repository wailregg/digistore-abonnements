import { describe, expect, test } from "bun:test";
import { addDays, endFor } from "./dates";
import { normPhone, samePhone, searchKey, waNumber } from "./phone";
import { planRestore } from "./backup";
import { demoData } from "./demo";
import { DEFAULT_SETTINGS, accountEnd, accountLife, currentSubs, fillTemplate, freeSlots, moveDue, nextMove, renewalCount, renewalId, replacements } from "./logic";
import { accountDate, guessDate, parseFolder } from "./importer";
import type { Account, Data, Sub } from "./types";

const sub = (o: Partial<Sub>): Sub => ({
  id: "s",
  client_id: "c",
  product: "Netflix",
  months: 1,
  start_date: "2026-11-01",
  end_date: "2026-12-01",
  account_id: null,
  profile: null,
  devices: 1,
  price: null,
  paid: true,
  pay_method: "",
  last_move: null,
  note: "",
  created_at: "2026-11-01T00:00:00Z",
  ...o,
});

describe("30-day months", () => {
  test("one month is 30 days, six months 180", () => {
    expect(endFor("2026-11-18", 1)).toBe("2026-12-18");
    expect(endFor("2026-01-31", 1)).toBe("2026-03-02");
    expect(endFor("2026-11-18", 6)).toBe(addDays("2026-11-18", 180));
  });
});

describe("phones", () => {
  test("WhatsApp +213 and local 0 forms match", () => {
    expect(normPhone("+213 661 00 12 34")).toBe("0661001234");
    expect(normPhone("0661 00 12 34")).toBe("0661001234");
    expect(normPhone("00213661001234")).toBe("0661001234");
    expect(normPhone("@Nour.DZ")).toBe("@nour.dz");
    expect(searchKey("+213 661")).toBe("0661");
    expect(waNumber("0661001234")).toBe("213661001234");
    expect(samePhone("@Nour.DZ", normPhone("@nour.dz"))).toBe(true);
    expect(samePhone("", "")).toBe(false);
  });
});

describe("subscriptions", () => {
  test("the newest subscription per client and product is the current one", () => {
    const a = sub({ id: "a", end_date: "2026-11-01" });
    const b = sub({ id: "b", end_date: "2026-12-01" });
    expect(currentSubs([a, b]).map((s) => s.id)).toEqual(["b"]);
  });
  test("several profiles of the same product stay current together", () => {
    const p1 = sub({ id: "p1", account_id: "acc8", profile: 3, start_date: "2026-12-02", end_date: "2027-01-01" });
    const p2 = sub({ id: "p2", account_id: "acc3", profile: 1, start_date: "2026-12-02", end_date: "2027-01-01" });
    const p3 = sub({ id: "p3", account_id: "acc3", profile: 2, start_date: "2026-12-02", end_date: "2027-01-01" });
    expect(currentSubs([p1, p2, p3]).map((s) => s.id).sort()).toEqual(["p1", "p2", "p3"]);
  });
  test("a renewal replaces the old one, even in another slot", () => {
    const old = sub({ id: "old", account_id: "acc1", profile: 2, start_date: "2026-10-28", end_date: "2026-11-27" });
    const renewed = sub({ id: "new", account_id: "acc7", profile: 5, start_date: "2026-11-27", end_date: "2026-12-27" });
    const other = sub({ id: "other", account_id: "acc2", profile: 4, start_date: "2026-11-02", end_date: "2026-12-02" });
    expect(currentSubs([old, renewed, other]).map((s) => s.id).sort()).toEqual(["new", "other"]);
  });
  test("an edit or renewal of the same slot replaces it", () => {
    const a = sub({ id: "a", account_id: "acc1", profile: 1, start_date: "2026-11-01", end_date: "2026-12-01", created_at: "2026-11-01T00:00:00Z" });
    const b = sub({ id: "b", account_id: "acc1", profile: 1, start_date: "2026-11-20", end_date: "2026-12-20" });
    expect(currentSubs([a, b]).map((s) => s.id)).toEqual(["b"]);
  });
  test("multi-month clients on an account move every 30 days", () => {
    const s = sub({ months: 6, start_date: "2026-09-19", end_date: endFor("2026-09-19", 6), account_id: "acc" });
    expect(moveDue(s, "2026-11-18")).toEqual({ due: "2026-11-18", month: 3 });
    expect(moveDue({ ...s, last_move: "2026-11-18" }, "2026-11-18")).toBeNull();
    expect(moveDue({ ...s, account_id: null }, "2026-11-18")).toBeNull();
  });
  test("the next account change is counted from the last one, not from the first day", () => {
    // Due on 19/10, done on 25/10: the new account lasts until 24/11.
    const s = sub({ months: 6, start_date: "2026-09-19", end_date: endFor("2026-09-19", 6), account_id: "acc", last_move: "2026-10-25" });
    expect(moveDue(s, "2026-11-18")).toBeNull();
    expect(nextMove(s, "2026-11-18")).toBe("2026-11-24");
    expect(moveDue(s, "2026-11-26")).toEqual({ due: "2026-11-24", month: 3 });
    expect(nextMove(s, "2026-11-26")).toBe("2026-11-24");
    expect(nextMove({ ...s, last_move: "2027-03-01" }, "2027-03-05")).toBeNull();
  });
  test("renewing one profile keeps the client's other profiles", () => {
    const four = [1, 2, 3, 4].map((p) => sub({ id: "p" + p, account_id: "acc1", profile: p, start_date: "2026-11-30", end_date: "2026-12-30" }));
    const same = sub({ id: "r", account_id: "acc1", profile: 2, start_date: "2026-12-30", end_date: "2027-01-29" });
    expect(currentSubs([...four, same]).map((s) => s.id).sort()).toEqual(["p1", "p3", "p4", "r"]);
    // In another account it still takes the place of one profile only.
    const moved = { ...same, account_id: "acc9", profile: 5 };
    expect(currentSubs([...four, moved])).toHaveLength(4);
    // All four renewed on the same day, two of them elsewhere: nobody is left behind.
    const all = [1, 2].map((p) => sub({ id: "n" + p, account_id: "acc1", profile: p, start_date: "2026-12-30", end_date: "2027-01-29" }));
    const away = [1, 2].map((p) => sub({ id: "m" + p, account_id: "acc9", profile: p, start_date: "2026-12-30", end_date: "2027-01-29" }));
    expect(currentSubs([...four, ...away, ...all]).map((s) => s.id).sort()).toEqual(["m1", "m2", "n1", "n2"]);
  });
  test("the renew button closes the profile it was pressed on", () => {
    const ids = ["0a000001-1111-4111-8111-111111111111", "0a000002-2222-4222-8222-222222222222", "ffffffff-3333-4333-8333-333333333333"];
    const three = ids.map((id, i) => sub({ id, account_id: "acc1", profile: i + 1, start_date: "2026-11-30", end_date: "2026-12-30" }));
    for (const s of three) {
      const r = sub({ id: renewalId(s.id)!, account_id: "acc9", profile: 1, start_date: "2026-12-30", end_date: "2027-01-29" });
      expect(currentSubs([...three, r]).map((x) => x.id).sort()).toEqual([...ids.filter((id) => id !== s.id), r.id].sort());
    }
    expect(renewalId(ids[2])).toBe("00000000-3333-4333-8333-333333333333");
    expect(renewalId("demo-1")).toBeNull();
  });
  test("a slot that goes away and comes back stays one subscription", () => {
    const a = sub({ id: "a", account_id: "x", profile: 1, start_date: "2026-09-01", end_date: "2026-10-01" });
    const b = sub({ id: "b", account_id: "y", profile: 3, start_date: "2026-10-01", end_date: "2026-10-31" });
    const c = sub({ id: "c", account_id: "x", profile: 1, start_date: "2026-10-31", end_date: "2026-11-30" });
    expect(currentSubs([c, a, b]).map((s) => s.id)).toEqual(["c"]);
  });
  test("two sales with no account on one day both stay; an early renewal replaces", () => {
    const a = sub({ id: "a", product: "Shahid VIP" });
    const b = sub({ id: "b", product: "Shahid VIP" });
    expect(currentSubs([a, b])).toHaveLength(2);
    const early = sub({ id: "c", product: "Shahid VIP", start_date: "2026-11-28", end_date: "2026-12-28" });
    expect(currentSubs([a, early]).map((s) => s.id)).toEqual(["c"]);
  });
  test("four profiles bought at once are not three renewals", () => {
    const four = [1, 2, 3, 4].map((p) => sub({ id: "p" + p, account_id: "acc1", profile: p }));
    expect(renewalCount("c", four)).toBe(0);
    const again = four.map((s) => ({ ...s, id: "r" + s.profile, start_date: "2026-12-01", end_date: "2026-12-31" }));
    expect(renewalCount("c", [...four, ...again])).toBe(1);
    expect(replacements([...four, ...again]).size).toBe(4);
    expect(renewalCount("c", [sub({ id: "n" }), sub({ id: "s", product: "Spotify", start_date: "2026-12-05", end_date: "2027-01-04" })])).toBe(0);
  });
  test("empty profiles: never in an account that is over, longest account first", () => {
    const now = "2026-12-22";
    const acc = (id: string, activated_on: string | null, archived = false): Account => ({
      id, product: "Netflix", label: id, email: "", password: "", profiles: 2, device_limit: 5, activated_on, days: 30, supplier_end: null, note: "", archived, created_at: "",
    });
    const data: Data = {
      clients: [], expenses: [], settings: DEFAULT_SETTINGS,
      accounts: [acc("over", "2026-11-20"), acc("today", "2026-11-22"), acc("fresh", "2026-12-20"), acc("nodate", null), acc("old", "2026-12-20", true)],
      subs: [sub({ account_id: "fresh", profile: 1, start_date: "2026-12-20", end_date: "2027-01-19" })],
    };
    expect(freeSlots("Netflix", data, now).map((f) => f.account.id + f.profile)).toEqual(["fresh2", "today1", "today2", "nodate1", "nodate2"]);
    expect(freeSlots("Netflix", data, now, null, true).map((f) => f.account.id + f.profile)).toEqual(["over1", "over2"]);
  });
  test("templates fill name, product and date", () => {
    expect(fillTemplate("السلام عليكم {الاسم}، {الاشتراك} يكمّل {النهاية}", { name: "ياسين", product: "Netflix", end: "2026-11-18" })).toBe(
      "السلام عليكم ياسين، Netflix يكمّل 18/11",
    );
    expect(fillTemplate("السلام عليكم {الاسم}، x", {})).toBe("السلام عليكم، x");
  });
});

describe("full backup", () => {
  const file = () => ({ app: "digistore-abonnements", version: 1, data: demoData() });
  test("an empty app gets everything back; a complete one gets nothing", () => {
    const f = file();
    const empty: Data = { clients: [], accounts: [], subs: [], expenses: [], settings: DEFAULT_SETTINGS };
    const plan = planRestore(JSON.parse(JSON.stringify(f)), empty)!;
    expect(plan).toEqual({ clients: f.data.clients, accounts: f.data.accounts, subs: f.data.subs, expenses: f.data.expenses });
    expect(planRestore(f, f.data)).toEqual({ clients: [], accounts: [], subs: [], expenses: [] });
  });
  test("a deleted client comes back with his sales, and other files are refused", () => {
    const f = file();
    const gone = f.data.clients[0].id;
    const plan = planRestore(f, { ...f.data, clients: f.data.clients.slice(1), subs: f.data.subs.filter((s) => s.client_id !== gone) })!;
    expect(plan.clients.map((c) => c.id)).toEqual([gone]);
    expect(plan.subs.every((s) => s.client_id === gone)).toBe(true);
    expect(plan.subs.length).toBeGreaterThan(0);
    expect(planRestore({ data: f.data }, f.data)).toBeNull();
    expect(planRestore({ app: "digistore-abonnements", data: { clients: [] } }, f.data)).toBeNull();
    expect(planRestore(null, f.data)).toBeNull();
  });
});

describe("old files", () => {
  test("mixed month/day order is resolved when only one reading is recent", () => {
    expect(guessDate("1-11-2026", "2026-11-18")).toMatchObject({ suggested: "2026-11-01", sure: true });
    expect(guessDate("10-27-2026", "2026-11-18")).toMatchObject({ suggested: "2026-10-27", sure: true });
    expect(guessDate("11-10-2026", "2026-11-18")).toMatchObject({ sure: false });
  });
  test("account folders, profiles, x2, {6} and a second client in one profile", () => {
    const r = parseFolder(
      [
        { path: "les abonmont/netflix 1mounth/1 mounth (2)/account email.txt", text: "acc@example.com" },
        { path: "les abonmont/netflix 1mounth/1 mounth (2)/profile 3 {6} (10-28-2026).txt", text: "0550000001\n\n0550000002 (10-30-2026)" },
        { path: "les abonmont/netflix 1mounth/1 mounth (2)/profle 4.txt", text: "0550000003 x 2 ( 11-04-2026 )" },
        { path: "les abonmont/shahid vip/cliant num 1 (11-2-2026).txt", text: "1 mounth shahid vip\n\n0550000004" },
        { path: "les abonmont/HBO MAX/CLIENT 1 (10-31-2026).txt", text: "" },
      ],
      "2026-11-18",
    );
    expect(r.accounts).toEqual([{ key: "Netflix|1 mounth (2)", product: "Netflix", label: "حساب 2", email: "acc@example.com", activated: null }]);
    const [a, b, c, d, e] = r.entries;
    expect([a.profile, a.months, a.date?.suggested]).toEqual([3, 6, "2026-10-28"]);
    expect([b.profile, b.months, b.date?.suggested]).toEqual([3, 1, "2026-10-30"]);
    expect([c.profile, c.devices, c.date?.suggested]).toEqual([4, 2, "2026-11-04"]);
    expect([d.product, d.accountKey, d.date?.suggested]).toEqual(["Shahid VIP", null, "2026-11-02"]);
    expect([e.product, e.noPhone, e.date?.suggested]).toEqual(["HBO Max", true, "2026-10-31"]);
  });
});

describe("account days at the supplier", () => {
  test("an account lasts 30 days from its activation day", () => {
    expect(accountEnd("2026-11-18", 30)).toBe("2026-12-18");
    expect(accountEnd(null, 30)).toBeNull();
    const life = accountLife({ activated_on: "2026-11-10", days: 30, supplier_end: null }, "2026-11-18")!;
    expect([life.end, life.left, life.passed, life.total]).toEqual(["2026-12-10", 22, 8, 30]);
    expect(accountLife({ activated_on: null, days: 30, supplier_end: null }, "2026-11-18")).toBeNull();
    const gone = accountLife({ activated_on: "2026-10-01", days: 30, supplier_end: null }, "2026-11-18")!;
    expect([gone.left, gone.passed]).toEqual([-18, 30]);
  });

  test("activation day next to the account e-mail", () => {
    const now = "2026-11-18";
    expect(accountDate("email of the account 10-31-2026 acc@example.com", now)).toBe("2026-10-31");
    expect(accountDate("email of the account acc@example.com  (11-04-2026)", now)).toBe("2026-11-04");
    // 11-09 could be 9 Nov or 11 Sep; an account only lasts 30 days, so 9 Nov.
    expect(accountDate("acc@example.com (11-09-2026)", now)).toBe("2026-11-09");
    expect(accountDate("acc@example.com 11-12-2026", now)).toBe("2026-11-12");
    expect(accountDate("account email acc@example.com", now)).toBeNull();
    const r = parseFolder([{ path: "les abonmont/netflix 1mounth/1 mounth (3)/email of the account.txt", text: "acc@example.com  (11-04-2026)" }], now);
    expect(r.accounts[0].activated).toBe("2026-11-04");
  });
});

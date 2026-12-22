// Turns the database's change log into something he can read, and undo.
import { fmtShort } from "./dates";
import { clientName, money } from "./logic";
import type { Account, Change, Client, Data, Expense, Sub, Table } from "./types";

export type ChangeGroup = { at: string; changes: Change[] };

/** Changes saved by one press of a button share the same time. */
export function groupChanges(list: Change[]): ChangeGroup[] {
  const out: ChangeGroup[] = [];
  for (const c of list) {
    const last = out[out.length - 1];
    if (last && last.at === c.at) last.changes.push(c);
    else out.push({ at: c.at, changes: [c] });
  }
  return out;
}

const FIELDS: Record<string, string> = {
  name: "الاسم",
  phone: "الرقم",
  source: "منين جا",
  note: "الملاحظة",
  product: "الاشتراك",
  months: "المدة",
  start_date: "البداية",
  end_date: "النهاية",
  account_id: "الحساب",
  profile: "البروفايل",
  devices: "الأجهزة",
  price: "السعر",
  paid: "الخلاص",
  pay_method: "الدفع",
  last_move: "نهار التبديل",
  reminded_on: "التذكير",
  closed_on: "ما يجددش",
  label: "اسم الحساب",
  email: "الإيميل",
  password: "كلمة السر",
  profiles: "عدد البروفايلات",
  device_limit: "حد الأجهزة",
  supplier_end: "نهاية الحساب",
  activated_on: "نهار التفعيل",
  days: "مدة الحساب",
  archived: "مخبي",
  date: "النهار",
  amount: "المبلغ",
};

const SKIP = new Set(["id", "created_at", "updated_at"]);

export function changedFields(c: Change): string[] {
  if (!c.old || !c.new) return [];
  return Object.keys(c.new).filter((k) => !SKIP.has(k) && JSON.stringify(c.old![k] ?? null) !== JSON.stringify(c.new![k] ?? null));
}

function show(field: string, v: unknown, accounts: Map<string, Account>): string {
  if (field === "password") return v ? "••••" : "—";
  if (v == null || v === "") return "—";
  if (field === "account_id") return accounts.get(String(v))?.label ?? "حساب ممسوح";
  if (field === "price" || field === "amount") return money(Number(v));
  if (field === "paid") return v ? "خلّص" : "ما خلّصش";
  if (typeof v === "boolean") return v ? "إيه" : "لا";
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return fmtShort(String(v));
  const t = String(v);
  return t.length > 40 ? t.slice(0, 40) + "…" : t;
}

export type ChangeText = { title: string; lines: string[]; kind: "add" | "edit" | "delete" };

export function describe(c: Change, data: Data): ChangeText {
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const row = (c.new ?? c.old ?? {}) as Record<string, unknown>;
  const kind = c.op === "INSERT" ? "add" : c.op === "DELETE" ? "delete" : "edit";
  const verb = { add: "تزاد", edit: "تبدّل", delete: "تمسح" }[kind];
  let what = "";
  if (c.tbl === "clients") what = `الزبون ${clientName(row as unknown as Client)}`;
  else if (c.tbl === "accounts") what = `${(row as unknown as Account).product} ${(row as unknown as Account).label}`;
  else if (c.tbl === "expenses") what = `مصروف ${money((row as unknown as Expense).amount)}`;
  else if (c.tbl === "settings") what = "الإعدادات";
  else {
    const s = row as unknown as Sub;
    what = `${s.product} تاع ${clientName(data.clients.find((x) => x.id === s.client_id))}`;
  }
  const lines =
    c.tbl === "settings" ? [] : changedFields(c).map((f) => `${FIELDS[f] ?? f}: ${show(f, c.old![f], accounts)} ← ${show(f, c.new![f], accounts)}`);
  if (kind === "add" && c.tbl === "subscriptions") {
    const s = row as unknown as Sub;
    lines.push([`${fmtShort(s.start_date)} حتى ${fmtShort(s.end_date)}`, s.price ? money(s.price) : ""].filter(Boolean).join(" · "));
  }
  return { title: `${verb} ${what}`, lines, kind };
}

export type UndoPlan = {
  insert: { table: Table; row: Record<string, unknown> & { id: string } }[];
  update: { table: Table; id: string; patch: Record<string, unknown> }[];
};

const ORDER: Table[] = ["clients", "accounts", "subscriptions", "expenses"];

/**
 * What to write to bring back the state before a group of changes. Deleted rows come back, edited fields get
 * their old value. A field edited again since then is left alone, and added rows are never deleted.
 */
export function planUndo(g: ChangeGroup, data: Data): UndoPlan {
  const rows: Record<Table, { id: string }[]> = { clients: data.clients, accounts: data.accounts, subscriptions: data.subs, expenses: data.expenses };
  const back = new Set(g.changes.filter((c) => c.op === "DELETE").map((c) => c.row_id));
  const has = (table: Table, id: unknown) => back.has(String(id)) || rows[table].some((r) => r.id === id);
  const plan: UndoPlan = { insert: [], update: [] };
  for (const table of ORDER)
    for (const c of g.changes) {
      if (c.tbl !== table || !c.old) continue;
      const here = rows[table].find((r) => r.id === c.row_id) as Record<string, unknown> | undefined;
      if (c.op === "DELETE" && !here) {
        if (table === "subscriptions" && !has("clients", c.old.client_id)) continue;
        const row = { ...c.old, id: c.row_id } as Record<string, unknown> & { id: string };
        if (row.account_id && !has("accounts", row.account_id)) row.account_id = null;
        plan.insert.push({ table, row });
      }
      if (c.op === "UPDATE" && here) {
        const patch: Record<string, unknown> = {};
        for (const f of changedFields(c)) {
          if (JSON.stringify(here[f] ?? null) !== JSON.stringify(c.new![f] ?? null)) continue;
          if (f === "account_id" && c.old[f] && !has("accounts", c.old[f])) continue;
          patch[f] = c.old[f] ?? null;
        }
        if (Object.keys(patch).length > 0) plan.update.push({ table, id: c.row_id, patch });
      }
    }
  return plan;
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Change, Data, Settings, Table } from "./types";
import { DEFAULT_SETTINGS } from "./logic";
import { demoData } from "./demo";

// Public by design: access is protected by row-level security (owner only).
const SUPABASE_URL = "https://sgmovodxtxhxhmdfzwno.supabase.co";
const SUPABASE_KEY = "sb_publishable_As1BzvaHHTZ_8tF4EigDig_yNB1yG_S";

export const DEMO = import.meta.env.MODE === "demo" || new URLSearchParams(location.search).has("demo");

export const sb: SupabaseClient | null = DEMO
  ? null
  : createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "ds-abonnements-auth" },
    });

type Row = Record<string, unknown> & { id: string };

function mergeSettings(rows: { key: string; value: unknown }[]): Settings {
  const s: Settings = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    if (r.key === "templates" && r.value && typeof r.value === "object") {
      s.templates = { ...s.templates, ...(r.value as Settings["templates"]) };
    }
    if (r.key === "prices" && r.value && typeof r.value === "object") s.prices = r.value as Settings["prices"];
    if (r.key === "remind_before" && typeof r.value === "number") s.remind_before = r.value;
    if (r.key === "default_device_limit" && typeof r.value === "number") s.default_device_limit = r.value;
  }
  return s;
}

async function check<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

// ---------- demo backend: browser storage with invented clients ----------
const DEMO_KEY = "ds-abonnements-demo";

function demoLoad(): Data {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Data;
      return { ...d, settings: { ...structuredClone(DEFAULT_SETTINGS), ...d.settings, templates: { ...DEFAULT_SETTINGS.templates, ...d.settings.templates } } };
    }
  } catch {
    /* fall through */
  }
  const d = demoData();
  demoSave(d);
  return d;
}

function demoSave(d: Data) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(d));
  } catch {
    /* demo only */
  }
}

const DEMO_LOG = "ds-abonnements-demo-log";

function demoLogRead(): Change[] {
  try {
    return JSON.parse(localStorage.getItem(DEMO_LOG) ?? "[]") as Change[];
  } catch {
    return [];
  }
}

/** The real database keeps this log by itself; the demo writes its own. */
function demoLog(tbl: Change["tbl"], op: Change["op"], before: Row | null, after: Row | null, at = new Date().toISOString()) {
  const log = demoLogRead();
  log.unshift({ id: (log[0]?.id ?? 0) + 1, at, tbl, op, row_id: String((after ?? before)?.id ?? ""), old: before, new: after });
  try {
    localStorage.setItem(DEMO_LOG, JSON.stringify(log.slice(0, 200)));
  } catch {
    /* demo only */
  }
}

const tableKey: Record<Table, keyof Omit<Data, "settings">> = {
  clients: "clients",
  accounts: "accounts",
  subscriptions: "subs",
  expenses: "expenses",
};

type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** The server sends at most 1000 rows per request, so read page after page. */
async function all(table: Table): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const page = sb!.from(table).select("*").order("id").range(from, from + 999) as Page;
    const rows = (await check(page)) as unknown[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// ---------- public API ----------
export async function loadAll(): Promise<Data> {
  if (!sb) return demoLoad();
  const [clients, accounts, subs, expenses, settings] = await Promise.all([
    all("clients"),
    all("accounts"),
    all("subscriptions"),
    all("expenses"),
    check(sb.from("settings").select("key,value")),
  ]);
  return {
    clients: clients as Data["clients"],
    accounts: accounts as Data["accounts"],
    subs: subs as Data["subs"],
    expenses: expenses as Data["expenses"],
    settings: mergeSettings(settings as { key: string; value: unknown }[]),
  };
}

export async function insertRows<T extends Row>(table: Table, rows: T[]): Promise<T[]> {
  if (rows.length === 0) return [];
  if (!sb) {
    const d = demoLoad();
    (d[tableKey[table]] as unknown as T[]).push(...rows);
    demoSave(d);
    for (const r of rows) demoLog(table, "INSERT", null, r);
    return rows;
  }
  const out: T[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const part = await check(sb.from(table).insert(rows.slice(i, i + 500)).select());
    out.push(...(part as T[]));
  }
  return out;
}

export async function updateRow<T extends Row>(table: Table, id: string, patch: Partial<T>): Promise<T> {
  if (!sb) {
    const d = demoLoad();
    const list = d[tableKey[table]] as unknown as T[];
    const i = list.findIndex((r) => r.id === id);
    if (i < 0) throw new Error("not found");
    const before = list[i];
    list[i] = { ...list[i], ...patch };
    demoSave(d);
    demoLog(table, "UPDATE", before, list[i]);
    return list[i];
  }
  return (await check(sb.from(table).update(patch as never).eq("id", id).select().single())) as T;
}

/** The same change on several rows at once. */
export async function updateRows<T extends Row>(table: Table, ids: string[], patch: Partial<T>): Promise<T[]> {
  if (!sb) return Promise.all(ids.map((id) => updateRow<T>(table, id, patch)));
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const part = await check(sb.from(table).update(patch as never).in("id", ids.slice(i, i + 100)).select());
    out.push(...(part as T[]));
  }
  return out;
}

export async function deleteRow(table: Table, id: string): Promise<void> {
  if (!sb) {
    const d = demoLoad();
    const k = tableKey[table];
    const at = new Date().toISOString();
    if (table === "clients") for (const x of d.subs.filter((r) => r.client_id === id)) demoLog("subscriptions", "DELETE", x, null, at);
    if (table === "accounts")
      d.subs = d.subs.map((x) => {
        if (x.account_id !== id) return x;
        demoLog("subscriptions", "UPDATE", x, { ...x, account_id: null }, at);
        return { ...x, account_id: null };
      });
    demoLog(table, "DELETE", (d[k] as unknown as Row[]).find((r) => r.id === id) ?? null, null, at);
    (d[k] as unknown as Row[]) = (d[k] as unknown as Row[]).filter((r) => r.id !== id);
    if (table === "clients") d.subs = d.subs.filter((s) => s.client_id !== id);
    demoSave(d);
    return;
  }
  await check(sb.from(table).delete().eq("id", id));
}

export async function saveSetting(key: keyof Settings, value: unknown): Promise<void> {
  if (!sb) {
    const d = demoLoad();
    (d.settings as Record<string, unknown>)[key] = value;
    demoSave(d);
    return;
  }
  await check(sb.from("settings").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" }));
}

export async function isOwner(): Promise<boolean> {
  if (!sb) return true;
  const rows = await check(sb.from("app_owner").select("id"));
  return (rows as unknown[]).length > 0;
}

// ---------- change log and daily copies ----------
/** Newest first; before = id of the last one already shown. */
export async function loadChanges(limit: number, before?: number): Promise<Change[]> {
  if (!sb) return demoLogRead().filter((c) => !before || c.id < before).slice(0, limit);
  let q = sb.from("history").select("*").order("id", { ascending: false }).limit(limit);
  if (before) q = q.lt("id", before);
  return (await check(q)) as Change[];
}

/** One copy per day, kept 60 days in the database. The first of the day wins: the state before the day's work. */
export async function takeSnapshot(): Promise<void> {
  if (!sb) return;
  await check(sb.rpc("take_snapshot"));
}

export async function listSnapshots(): Promise<string[]> {
  if (!sb) return [];
  const rows = (await check(sb.from("snapshots").select("day").order("day", { ascending: false }))) as { day: string }[];
  return rows.map((r) => r.day);
}

export async function loadSnapshot(day: string): Promise<Omit<Data, "settings">> {
  const row = (await check(sb!.from("snapshots").select("data").eq("day", day).single())) as { data: Omit<Data, "settings"> };
  return row.data;
}

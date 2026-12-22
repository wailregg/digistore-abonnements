import type { Data } from "./types";
import { displayPhone } from "./phone";
import { diffDays, today } from "./dates";

const KEY = "ds-abonnements-last-backup";

export function lastBackup(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Excel-friendly file (UTF-8 with BOM, ";" separator for French Excel). */
export function downloadBackup(data: Data): void {
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const head = ["الاسم", "الرقم", "الاشتراك", "المدة (شهر)", "البداية", "النهاية", "الحساب", "إيميل الحساب", "البروفايل", "الأجهزة", "السعر", "خلّص", "الدفع", "جا من", "ملاحظة"];
  const rows = [...data.subs]
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .map((s) => {
      const c = clients.get(s.client_id);
      const a = s.account_id ? accounts.get(s.account_id) : undefined;
      return [
        c?.name ?? "",
        displayPhone(c?.phone ?? ""),
        s.product,
        s.months,
        s.start_date,
        s.end_date,
        a?.label ?? "",
        a?.email ?? "",
        s.profile ?? "",
        s.devices,
        s.price ?? "",
        s.paid ? "نعم" : "لا",
        s.pay_method,
        c?.source ?? "",
        [c?.note, s.note].filter(Boolean).join(" / "),
      ];
    });
  const esc = (v: unknown) => {
    const t = String(v ?? "");
    return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  save(csv, "text/csv;charset=utf-8", `abonnements-${today()}.csv`);
}

const APP = "digistore-abonnements";

/** Everything, in a file the app can put back with planRestore. */
export function downloadFullBackup(data: Data): void {
  save(JSON.stringify({ app: APP, version: 1, saved_on: today(), data }), "application/json", `abonnements-complet-${today()}.json`);
  try {
    localStorage.setItem(KEY, today());
  } catch {
    /* ignore */
  }
}

/** Days since the last full copy on this device; Infinity when there was none. */
export function daysSinceBackup(now: string): number {
  const last = lastBackup();
  return last ? diffDays(last, now) : Infinity;
}

type Rows = Omit<Data, "settings">;

/** What the file has and the app no longer has. null when the file is not a full backup. */
export function planRestore(file: unknown, now: Data): Rows | null {
  const f = file as { app?: string; data?: Partial<Rows> } | null;
  const d = f?.data;
  if (f?.app !== APP || !d || ![d.clients, d.accounts, d.subs, d.expenses].every(Array.isArray)) return null;
  const old = d as Rows;
  const missing = <T extends { id: string }>(saved: T[], here: T[]): T[] => {
    const ids = new Set(here.map((r) => r.id));
    return saved.filter((r) => !ids.has(r.id));
  };
  const clients = missing(old.clients, now.clients);
  const accounts = missing(old.accounts, now.accounts);
  const clientIds = new Set([...now.clients, ...clients].map((c) => c.id));
  const accountIds = new Set([...now.accounts, ...accounts].map((a) => a.id));
  const known = (id: string | null) => (id && accountIds.has(id) ? id : null);
  return {
    clients,
    accounts,
    subs: missing(old.subs, now.subs)
      .filter((s) => clientIds.has(s.client_id))
      .map((s) => (known(s.account_id) ? s : { ...s, account_id: null, profile: null })),
    expenses: missing(old.expenses, now.expenses).map((e) => ({ ...e, account_id: known(e.account_id) })),
  };
}

function save(text: string, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

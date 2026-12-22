// The two things he does all day on a sale that exists: renew it, or move it to another account.
import { useMemo, useState } from "react";
import { useStore } from "./lib/store";
import { diffDays, endFor, fmtLong, fmtShort, monthsLabel, today } from "./lib/dates";
import { PAY_METHODS, accountEnded, accountLife, clientName, listPrice, money, renewalId, subMessage, uid } from "./lib/logic";
import { bestSlot, moveNote, slotKey, slotOptions, slotText, type SlotOption } from "./lib/slots";
import type { Account, Sub } from "./lib/types";
import { MessageBox } from "./components";
import { Icon, ProductChip, Seg, Sheet } from "./ui";

export function toPrice(text: string): number | null {
  const digits = text.replace(/[^\d]/g, "");
  return digits ? Number(digits) : null;
}

/** Writes the change of account on the sale. */
export function useMove() {
  const { data, update } = useStore();
  return async (sub: Sub, account: Account, profile: number) => {
    const now = today();
    const fresh = data.subs.find((s) => s.id === sub.id) ?? sub;
    await update("subscriptions", sub.id, {
      account_id: account.id,
      profile,
      last_move: now,
      note: moveNote(fresh.note, account, profile, now),
    });
  };
}

function SlotSelect({ options, value, onChange, id }: { options: SlotOption[]; value: string; onChange: (k: string) => void; id: string }) {
  const { data } = useStore();
  const now = today();
  const clients = useMemo(() => new Map(data.clients.map((c) => [c.id, c])), [data.clients]);
  const group = (kind: SlotOption["kind"], label: string) => {
    const list = options.filter((o) => o.kind === kind);
    if (list.length === 0) return null;
    return (
      <optgroup label={label}>
        {list.map((o) => (
          <option key={slotKey(o.account.id, o.profile)} value={slotKey(o.account.id, o.profile)}>
            {slotText(o, clients, now)}
          </option>
        ))}
      </optgroup>
    );
  };
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">اختار البلاصة…</option>
      {group("free", "بروفايلات فارغين")}
      {group("shared", "مع زبون آخر")}
      {group("ended", "حسابات كمّلو")}
    </select>
  );
}

export { SlotSelect };

export function RenewSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, add, toast } = useStore();
  const now = today();
  const [sub] = useState(() => data.subs.find((s) => s.id === id)!);
  const client = data.clients.find((c) => c.id === sub.client_id);
  const old = data.accounts.find((a) => a.id === sub.account_id);
  const [months, setMonths] = useState(sub.months);
  const [fromEnd, setFromEnd] = useState(sub.end_date >= now);
  const [price, setPrice] = useState<string | null>(null);
  const [paid, setPaid] = useState(true);
  const [pay, setPay] = useState(sub.pay_method || "BaridiMob");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string } | null>(null);

  const options = useMemo(() => slotOptions(sub.product, data, now, { skipSub: sub.id, devices: sub.devices }), [data, now, sub]);
  const keep = !!old && !old.archived && !accountEnded(old, now);
  const [slot, setSlot] = useState(() => {
    if (keep) return slotKey(old!.id, sub.profile);
    const best = bestSlot(options, now);
    return best ? slotKey(best.account.id, best.profile) : "";
  });
  const [accountId, profileText] = slot.split("|");
  const account = data.accounts.find((a) => a.id === accountId);
  const profile = account && profileText ? Number(profileText) : null;
  const moved = !!account && (account.id !== sub.account_id || profile !== sub.profile);

  const usual = months === sub.months && sub.price != null ? sub.price : listPrice(data.settings, sub.product, months, sub.devices);
  const priceText = price ?? (usual != null ? String(usual) : "");
  const start = fromEnd ? sub.end_date : now;
  const end = endFor(start, months);
  const life = account ? accountLife(account, now) : null;
  const monthOptions = [...new Set([1, 3, 6, 12, sub.months])].sort((a, b) => a - b);

  async function save() {
    setBusy(true);
    try {
      const linked = renewalId(sub.id);
      await add("subscriptions", [
        {
          id: linked && !data.subs.some((s) => s.id === linked) ? linked : uid(),
          client_id: sub.client_id,
          product: sub.product,
          months,
          start_date: start,
          end_date: end,
          account_id: account?.id ?? null,
          profile,
          devices: sub.devices,
          price: toPrice(priceText),
          paid,
          pay_method: pay,
          last_move: null,
          note: "",
          created_at: new Date().toISOString(),
        },
      ]);
      toast("تسجّل التجديد");
      const o = { client, product: sub.product, end, account, profile };
      const text = subMessage("renewed", data.settings, o) + (moved ? "\n\n" + subMessage("welcome", data.settings, o) : "");
      setDone({ text });
    } catch {
      /* the store already said why */
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <Sheet title="تجدّد ✓" onClose={onClose}>
        <span className="b">
          {clientName(client)} · يكمّل {fmtLong(end)}
        </span>
        <MessageBox client={client} initial={done.text} onSent={onClose} />
        <button className="btn-plain" style={{ alignSelf: "center" }} onClick={onClose}>
          خلاص، بلا رسالة
        </button>
      </Sheet>
    );

  return (
    <Sheet title={`جدّد ${clientName(client)}`} onClose={onClose}>
      <div className="row between">
        <ProductChip product={sub.product} />
        <span className="small b">
          {diffDays(now, sub.end_date) < 0 ? "كمّل" : "يكمّل"} {fmtShort(sub.end_date)}
          {sub.devices > 1 ? ` · ×${sub.devices} أجهزة` : ""}
        </span>
      </div>
      <fieldset>
        <legend className="legend">المدة</legend>
        <Seg options={monthOptions.map((m) => ({ value: m, label: monthsLabel(m) }))} value={months} onChange={setMonths} />
      </fieldset>
      {sub.end_date !== now && (
        <fieldset>
          <legend className="legend">يبدا من</legend>
          <Seg
            options={[
              { value: true, label: `نهار النهاية ${fmtShort(sub.end_date)}` },
              { value: false, label: `اليوم ${fmtShort(now)}` },
            ]}
            value={fromEnd}
            onChange={setFromEnd}
          />
        </fieldset>
      )}
      {options.length > 0 && (
        <div className="field">
          <label htmlFor="rn-slot">الحساب والبروفايل</label>
          {keep && (
            <button
              type="button"
              className="btn"
              aria-pressed={!moved}
              onClick={() => setSlot(slotKey(old!.id, sub.profile))}
              style={!moved ? { background: "var(--ink)", color: "var(--yellow)" } : {}}
            >
              نفس البلاصة: {old!.label}
              {sub.profile ? ` · بروفايل ${sub.profile}` : ""}
            </button>
          )}
          <SlotSelect id="rn-slot" options={options.filter((o) => !keep || o.account.id !== old!.id || o.profile !== sub.profile)} value={moved ? slot : ""} onChange={setSlot} />
          {!keep && old && <span className="small b">{old.label} اللي كان فيه كمّل، على هذا اقترحنا بلاصة أخرى.</span>}
          {life && life.end < end && (
            <span className="small muted">
              {account!.label} يكمّل {fmtShort(life.end)}، قبل الزبون. البرنامج يفكّرك تنقلو.
            </span>
          )}
        </div>
      )}
      <div className="grid2" style={{ alignItems: "end" }}>
        <div className="field">
          <label htmlFor="rn-price">السعر (دج)</label>
          <input id="rn-price" className="input" inputMode="numeric" value={priceText} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <Seg
          options={[
            { value: true, label: "خلّص" },
            { value: false, label: "ما خلّصش" },
          ]}
          value={paid}
          onChange={setPaid}
        />
      </div>
      <Seg options={PAY_METHODS.map((m) => ({ value: m, label: m }))} value={pay} onChange={setPay} ltr />
      <div className="col" style={{ padding: "10px 12px", background: "var(--mint)", border: "2px solid var(--ink)" }}>
        <span className="small b">يكمّل في</span>
        <span className="bb" style={{ fontSize: 19 }}>
          {fmtLong(end)}
        </span>
      </div>
      <button className="btn btn-y btn-big" disabled={busy} onClick={() => void save()}>
        <Icon name="check" stroke={2.8} />
        سجّل التجديد{toPrice(priceText) ? ` · ${money(toPrice(priceText)!)}` : ""}
      </button>
    </Sheet>
  );
}

export function MoveSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, toast } = useStore();
  const now = today();
  const move = useMove();
  const [sub] = useState(() => data.subs.find((s) => s.id === id)!);
  const client = data.clients.find((c) => c.id === sub.client_id);
  const from = data.accounts.find((a) => a.id === sub.account_id);
  const options = useMemo(
    () => slotOptions(sub.product, data, now, { skipSub: sub.id, devices: sub.devices }).filter((o) => o.account.id !== sub.account_id || o.profile !== sub.profile),
    [data, now, sub],
  );
  const [slot, setSlot] = useState(() => {
    const best = bestSlot(options.filter((o) => o.account.id !== sub.account_id), now);
    return best ? slotKey(best.account.id, best.profile) : "";
  });
  const [text, setText] = useState<string | null>(null);
  const pick = options.find((o) => slotKey(o.account.id, o.profile) === slot);

  async function save() {
    if (!pick) return;
    try {
      await move(sub, pick.account, pick.profile);
      toast(`تبدّل لـ ${pick.account.label} · بروفايل ${pick.profile}`);
      setText(subMessage("move", data.settings, { client, product: sub.product, end: sub.end_date, account: pick.account, profile: pick.profile }));
    } catch {
      /* the store already said why */
    }
  }

  return (
    <Sheet title={text ? "تبدّل ✓" : `بدّل حساب ${clientName(client)}`} onClose={onClose}>
      {text ? (
        <>
          <MessageBox client={client} initial={text} onSent={onClose} />
          <button className="btn-plain" style={{ alignSelf: "center" }} onClick={onClose}>
            خلاص، بلا رسالة
          </button>
        </>
      ) : (
        <>
          <span className="b">
            دروك: {from?.label ?? "بلا حساب"}
            {sub.profile ? ` · بروفايل ${sub.profile}` : ""}
          </span>
          <div className="field">
            <label htmlFor="mv-slot">البلاصة الجديدة</label>
            <SlotSelect id="mv-slot" options={options} value={slot} onChange={setSlot} />
          </div>
          {options.length === 0 && (
            <div className="empty small">
              ما كاين حتى حساب آخر تاع <span dir="ltr">{sub.product}</span>. زيد حساب جديد من «الزبائن».
            </div>
          )}
          {pick?.full && <span className="small b" style={{ padding: "8px 10px", background: "var(--coral)", border: "2px solid var(--ink)" }}>{pick.account.label} وصل للحد تاع الأجهزة.</span>}
          <span className="small muted">تاريخ النهاية تاع الزبون ما يتبدّلش: {fmtShort(sub.end_date)}.</span>
          <button className="btn btn-y btn-big" disabled={!pick} onClick={() => void save()}>
            <Icon name="swap" />
            بدّلو
          </button>
        </>
      )}
    </Sheet>
  );
}

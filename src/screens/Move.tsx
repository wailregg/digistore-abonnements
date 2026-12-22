// Empties an account: every client who still has time gets a place elsewhere, then his message.
import { useMemo, useState } from "react";
import { useStore } from "../lib/store";
import { daysLabel, fmtShort, today } from "../lib/dates";
import { accountLife, clientName, currentSubs, daysLeft, isActive, subMessage } from "../lib/logic";
import { planMoves, slotKey, slotOptions } from "../lib/slots";
import { useDayState } from "../lib/dayState";
import { displayPhone } from "../lib/phone";
import { contact } from "../lib/contact";
import type { Sub } from "../lib/types";
import { AccountForm } from "../components";
import { SlotSelect, useMove } from "../sheets";
import { copyText, Header, Icon, Nav, Phone, ProductChip } from "../ui";

export function MoveScreen({ id }: { id: string }) {
  const { data, update, toast } = useStore();
  const now = today();
  const move = useMove();
  const from = data.accounts.find((a) => a.id === id);
  const [picks, setPicks] = useState<Record<string, string>>({});
  // Sales moved from here today: their messages stay on the screen until they are sent.
  const [moved, setMoved] = useDayState<string[]>("moved:" + id, []);
  const [sent, setSent] = useDayState<string[]>("move-sent:" + id, []);
  const [busy, setBusy] = useState(false);
  const [newAccount, setNewAccount] = useState(false);

  const life = from ? accountLife(from, now) : null;
  const cur = useMemo(() => currentSubs(data.subs), [data.subs]);
  const inside = cur.filter((s) => s.account_id === id && isActive(s, now)).sort((a, b) => (a.profile ?? 99) - (b.profile ?? 99) || a.end_date.localeCompare(b.end_date));
  // Whoever ends with the account does not need another one: he renews or he stops.
  const stay = life ? inside.filter((s) => s.end_date <= life.end) : [];
  const go = inside.filter((s) => !stay.includes(s));

  // His own choices are placed first, the rest is filled in around them.
  const plan = useMemo(() => {
    const chosen = new Map(Object.entries(picks).filter(([, k]) => k));
    const view = {
      ...data,
      subs: data.subs.map((s) => {
        const k = chosen.get(s.id);
        if (!k) return s;
        const [account_id, p] = k.split("|");
        return { ...s, account_id, profile: Number(p) };
      }),
    };
    const auto = planMoves(go.filter((s) => !chosen.has(s.id)), view, now);
    const out = new Map<string, string>();
    for (const s of go) {
      const a = auto.get(s.id);
      const k = chosen.get(s.id) ?? (a ? slotKey(a.account_id, a.profile) : "");
      if (k) out.set(s.id, k);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, picks, now, id]);

  if (!from)
    return (
      <div className="app">
        <Header back={{ href: "#/", label: "الرئيسية" }}>
          <h1>ما لقيتش هذا الحساب</h1>
        </Header>
        <Nav active="home" />
      </div>
    );

  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const place = (k: string | undefined) => {
    if (!k) return null;
    const [a, p] = k.split("|");
    const account = accounts.get(a);
    return account ? { account, profile: Number(p) } : null;
  };

  async function apply(list: Sub[]) {
    setBusy(true);
    try {
      for (const s of list) {
        const p = place(plan.get(s.id));
        if (!p) continue;
        await move(s, p.account, p.profile);
        setMoved((m) => [...m, s.id]);
      }
      toast(list.length === 1 ? "تبدّل" : "تبدّلو كامل. دروك ابعثلهم");
    } catch {
      /* the store already said why; those done stay done */
    } finally {
      setBusy(false);
    }
  }

  const messages = moved.map((mid) => data.subs.find((s) => s.id === mid)).filter((s): s is Sub => !!s && !!s.account_id && s.account_id !== id);
  const ready = go.filter((s) => plan.has(s.id));

  return (
    <div className="app">
      <Header back={{ href: `#/account/${id}`, label: from.label }}>
        <div className="row">
          <ProductChip product={from.product} />
          <h1>انقل زبائن {from.label}</h1>
        </div>
        <p className="b" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
          {life ? `الحساب ${life.left < 0 ? "كمّل" : "يكمّل"} ${fmtShort(life.end)}. ` : ""}
          البرنامج اختار بلاصة لكل واحد. شوفها، بدّلها إذا حبيت، ومبعد اضغط.
        </p>
      </Header>

      {go.length > 0 && (
        <section className="sec" aria-label="اللي لازم يتنقلو">
          <h2>لازم يتنقلو · {go.length}</h2>
          {go.map((s) => {
            const c = clients.get(s.client_id);
            const options = slotOptions(s.product, data, now, { skipSub: s.id, skipAccount: id, devices: s.devices });
            const k = plan.get(s.id) ?? "";
            return (
              <article key={s.id} className="box pad col" style={{ gap: 8 }}>
                <div className="row">
                  <span className="slot" style={{ background: "var(--yellow)" }}>
                    {s.profile ?? "؟"}
                  </span>
                  <a className="col grow" href={`#/client/${s.client_id}`}>
                    <span className="b">
                      {clientName(c)} {s.devices > 1 && <span className="small muted">×{s.devices} أجهزة</span>}
                    </span>
                    <Phone value={c?.name ? displayPhone(c.phone) : ""} className="small muted" />
                  </a>
                  <span className="small b">
                    {daysLabel(daysLeft(s, now))} · {fmtShort(s.end_date)}
                  </span>
                </div>
                <label className="small muted" htmlFor={"mv-" + s.id}>
                  البلاصة الجديدة
                </label>
                <SlotSelect id={"mv-" + s.id} options={options} value={k} onChange={(v) => setPicks((x) => ({ ...x, [s.id]: v }))} />
                <button className="btn btn-m" disabled={!k || busy} onClick={() => void apply([s])}>
                  <Icon name="swap" size={18} />
                  بدّلو وحدو
                </button>
              </article>
            );
          })}
          {ready.length < go.length && (
            <div className="empty small">
              ما كفاتش البلاصة: {go.length - ready.length} بلا بلاصة. زيد حساب جديد ولا اختارلهم بروفايل مشترك.
              <button className="btn btn-y" onClick={() => setNewAccount(true)}>
                <Icon name="plus" size={18} />
                حساب <span dir="ltr">{from.product}</span> جديد
              </button>
            </div>
          )}
          {ready.length > 1 && (
            <button
              className="btn btn-y btn-big"
              disabled={busy}
              onClick={() => {
                if (confirm(`نبدّلو ${ready.length} زبائن كيما راه مكتوب؟ الرسائل تبعثهم انت مبعد.`)) void apply(ready);
              }}
            >
              <Icon name="swap" />
              {busy ? "نبدّلو…" : `بدّلهم كامل · ${ready.length}`}
            </button>
          )}
        </section>
      )}

      {messages.length > 0 && (
        <section className="sec" aria-label="الرسائل">
          <h2>
            ابعثلهم الحساب الجديد · {messages.filter((s) => sent.includes(s.id)).length} من {messages.length}
          </h2>
          <div className="box divide">
            {messages.map((s) => {
              const c = clients.get(s.client_id);
              const a = accounts.get(s.account_id!);
              const text = subMessage("move", data.settings, { client: c, product: s.product, end: s.end_date, account: a, profile: s.profile });
              const t = contact(c, text);
              const done = sent.includes(s.id);
              const mark = () => setSent((x) => (x.includes(s.id) ? x : [...x, s.id]));
              return (
                <div key={s.id} className="row" style={{ minHeight: 58, padding: "6px 12px" }}>
                  <a className="col grow" href={`#/client/${s.client_id}`}>
                    <span className="b">{clientName(c)}</span>
                    <span className="small muted">
                      {a?.label} · بروفايل {s.profile}
                    </span>
                  </a>
                  {t ? (
                    <a
                      className={"btn " + (done ? "btn-k" : "btn-m")}
                      style={{ minWidth: 92 }}
                      href={t.href}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => {
                        if (t.copyFirst) void copyText(text);
                        mark();
                      }}
                    >
                      {done ? "تبعثت ✓" : "ابعث"}
                    </a>
                  ) : (
                    <button className={"btn " + (done ? "btn-k" : "")} onClick={() => void copyText(text).then((ok) => (ok ? (toast("تنسخت الرسالة"), mark()) : toast("ما قدرتش ننسخ")))}>
                      {done ? "تنسخت ✓" : "انسخ"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="sec" aria-label="الباقي" style={{ paddingBottom: 24 }}>
        {go.length === 0 && (
          <div className="empty">
            {messages.length > 0 ? "كامل تنقلو." : "ما كاين حتى واحد لازم يتنقل من هذا الحساب."}
            {inside.length === 0 && !from.archived && life && life.left < 0 && (
              <button
                className="btn"
                onClick={() =>
                  void update("accounts", id, { archived: true }).then(
                    () => toast("تخبّى الحساب، والسجل يبقى"),
                    () => undefined,
                  )
                }
              >
                <Icon name="folder" size={18} />
                خبّي {from.label}
              </button>
            )}
          </div>
        )}
        {stay.length > 0 && (
          <div className="box pad col" style={{ gap: 4 }}>
            <span className="b">يكمّلو مع الحساب، ما يتنقلوش · {stay.length}</span>
            <span className="small muted" style={{ lineHeight: 1.7 }}>
              {stay.map((s) => `${clientName(clients.get(s.client_id))} ${fmtShort(s.end_date)}`).join(" · ")}. كي يجدّدو، البرنامج يقترحلهم حساب آخر.
            </span>
          </div>
        )}
      </section>

      {newAccount && <AccountForm product={from.product} onClose={() => setNewAccount(false)} />}
      <Nav active="home" />
    </div>
  );
}

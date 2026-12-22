import { useState } from "react";
import { useStore } from "../lib/store";
import { daysLabel, diffDays, fmtDayMonth, fmtFull, fmtLong, fmtShort, monthsLabel, today } from "../lib/dates";
import { TINT, clientName, currentSubs, daysLeft, initial, money, renewalCount, replacements, subMessage, toneOf, TONE_BG, SOURCES } from "../lib/logic";
import { displayPhone, isHandle, normPhone, waPickLink } from "../lib/phone";
import { contact } from "../lib/contact";
import type { TemplateKey } from "../lib/types";
import { MessageBox } from "../components";
import { MoveSheet, RenewSheet } from "../sheets";
import { Avatar, copyText, Header, Icon, Nav, Phone, ProductChip, Seg, Sheet } from "../ui";

export function ClientCard({ id }: { id: string }) {
  const { data, update, remove, toast } = useStore();
  const now = today();
  const c = data.clients.find((x) => x.id === id);
  const [msgFor, setMsgFor] = useState<{ id: string; key: TemplateKey } | null>(null);
  const [renewing, setRenewing] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [noteEdit, setNoteEdit] = useState(false);
  const [note, setNote] = useState(c?.note ?? "");

  if (!c)
    return (
      <div className="app">
        <Header back={{ href: "#/clients", label: "الزبائن" }}>
          <h1>ما لقيتش هذا الزبون</h1>
        </Header>
        <Nav active="clients" />
      </div>
    );

  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const all = data.subs.filter((s) => s.client_id === c.id).sort((a, b) => b.start_date.localeCompare(a.start_date));
  const current = currentSubs(all)
    .sort((a, b) => b.end_date.localeCompare(a.end_date))
    // A profile he dropped more than 30 days ago stays in the history only, when a newer one exists.
    .filter((s, _i, list) => daysLeft(s, now) >= -30 || !list.some((o) => o.product === s.product && o.end_date > s.end_date));
  const renewalIds = new Set(replacements(all).values());
  const renewals = renewalCount(c.id, data.subs);
  const first = all.length ? all[all.length - 1].start_date : null;
  const wa = contact(c, "");
  const spent = all.filter((s) => s.paid).reduce((n, s) => n + (s.price ?? 0), 0);
  const toggle = (id: string, key: TemplateKey) => setMsgFor((m) => (m?.id === id && m.key === key ? null : { id, key }));

  return (
    <div className="app">
      <Header back={{ href: "#/clients", label: "الزبائن" }}>
        <div className="row" style={{ gap: 14 }}>
          <Avatar letter={initial(c)} bg="var(--mint)" size={64} />
          <div className="col grow">
            <h1>{clientName(c)}</h1>
            <Phone value={c.name ? displayPhone(c.phone) : ""} className="b" />
            <span className="small" style={{ color: "#3d3b34" }}>
              {first ? `زبون من ${fmtDayMonth(first)} · ${all.length === 1 ? "شرا مرة وحدة" : `شرا ${all.length} مرات`}` : "ما شرا والو مازال"}
              {c.source ? ` · جا من ${c.source}` : ""}
              {spent > 0 ? ` · خلّص ${money(spent)} في المجموع` : ""}
            </span>
            {renewals >= 3 && (
              <span className="chip row" style={{ alignSelf: "flex-start", marginTop: 4, gap: 4, background: "var(--ink)", color: "var(--yellow)" }}>
                <Icon name="star" size={14} stroke={2.4} />
                زبون وفي · {renewals} تجديدات · تقدر تديرلو تخفيض
              </span>
            )}
          </div>
          <button className="btn icon" aria-label="بدّل معلومات الزبون" onClick={() => setEditing(true)}>
            <Icon name="edit" />
          </button>
        </div>
        <div className="grid3">
          {wa ? (
            <a className="btn btn-m" href={wa.href} target="_blank" rel="noreferrer">
              <Icon name="chat" size={18} />
              {wa.copyFirst ? "إنستغرام" : "واتساب"}
            </a>
          ) : (
            <span />
          )}
          {/^0\d{9}$/.test(c.phone) ? (
            <a className="btn" href={`tel:${c.phone}`}>
              <Icon name="phone" size={18} />
              اتصل
            </a>
          ) : isHandle(c.phone) ? (
            <a className="btn" href={waPickLink("")} target="_blank" rel="noreferrer">
              <Icon name="chat" size={18} />
              واتساب
            </a>
          ) : (
            <span />
          )}
          <button className="btn" onClick={() => void copyText(c.phone).then((ok) => toast(ok ? "تنسخ الرقم" : "ما قدرتش ننسخ"))}>
            <Icon name="copy" size={18} />
            انسخ
          </button>
        </div>
      </Header>

      <section className="sec">
        <div className="row between">
          <h2 style={{ fontSize: 18 }}>{current.length > 1 ? "الاشتراكات تاعو" : "الاشتراك"}</h2>
          <a className="btn" href={`#/add?client=${c.id}`}>
            <Icon name="plus" size={18} />
            اشتراك آخر
          </a>
        </div>
        {current.length === 0 && <div className="empty">ما عندو حتى اشتراك.</div>}
        {current.map((s) => {
          const d = daysLeft(s, now);
          const tone = toneOf(d);
          const a = s.account_id ? accounts.get(s.account_id) : undefined;
          const total = diffDays(s.start_date, s.end_date);
          const passed = Math.min(total, Math.max(0, diffDays(s.start_date, now)));
          const tpl: TemplateKey = !s.paid ? "pay" : d < 0 ? "ended" : "renew";
          const open = msgFor?.id === s.id ? msgFor.key : null;
          return (
            <div key={s.id} className="box" style={{ boxShadow: "5px 5px 0 var(--ink)" }}>
              <div className="row between" style={{ padding: "12px 14px", borderBottom: "2px solid var(--ink)" }}>
                <ProductChip product={s.product} />
                <span className="b" style={{ fontSize: 13 }}>
                  {monthsLabel(s.months)}
                  {a ? ` · ${a.label}` : ""}
                  {s.profile ? ` · بروفايل ${s.profile}` : ""}
                </span>
              </div>
              <div className="col" style={{ padding: "16px 14px", gap: 6, background: TONE_BG[tone], color: tone === "gone" ? "#fff" : "var(--ink)", borderBottom: "2px solid var(--ink)" }}>
                <span className="b" style={{ fontSize: 13 }}>
                  {d < 0 ? "كمّل" : "ينتهي"}
                </span>
                <span style={{ fontSize: 34, lineHeight: 1.15, fontWeight: 900 }}>{daysLabel(d)}</span>
                <span className="b" style={{ fontSize: 15 }}>
                  {fmtLong(s.end_date)}
                </span>
                <div className="bar" aria-hidden="true" style={{ marginTop: 8, borderColor: tone === "gone" ? "#fff" : "var(--ink)" }}>
                  <span style={{ width: `${total ? (passed / total) * 100 : 100}%` }} />
                </div>
                <div className="row between small">
                  <span>بدا {fmtFull(s.start_date)}</span>
                  <span>
                    {passed} من {total} يوم
                  </span>
                </div>
              </div>
              <div className="grid2" style={{ gap: 0 }}>
                <Cell label="الحساب" value={a ? (a.email || a.label) : "—"} ltr={!!a?.email} />
                <Cell label="الدفع" value={`${s.pay_method || "—"} · ${s.paid ? "خلّص" : "ما خلّصش"}${s.price ? ` · ${money(s.price)}` : " · بلا سعر"}`} side />
                <Cell label="الأجهزة" value={s.devices > 1 ? `×${s.devices} أجهزة` : "جهاز واحد"} last />
                <Cell label="ملاحظة" value={s.note || "—"} side last />
              </div>
              {(s.reminded_on || s.closed_on) && (
                <div className="row wrap small b" style={{ padding: "8px 12px", borderTop: "2px solid var(--ink)", background: "var(--paper)" }}>
                  {s.reminded_on && <span>✓ تفكّر نهار {fmtShort(s.reminded_on)}</span>}
                  {s.closed_on && (
                    <span className="row grow between">
                      قالك ما يجددش ({fmtShort(s.closed_on)})
                      <button className="btn-plain" style={{ minHeight: 32, textDecoration: "underline" }} onClick={() => void update("subscriptions", s.id, { closed_on: null }).then(() => toast("رجع للقائمة"), () => undefined)}>
                        رجّعو
                      </button>
                    </span>
                  )}
                </div>
              )}
              <div className="grid2" style={{ padding: 12, borderTop: "2px solid var(--ink)" }}>
                <button className="btn btn-y" style={{ minHeight: 52 }} onClick={() => setRenewing(s.id)}>
                  <Icon name="refresh" size={18} />
                  جدّد
                </button>
                <button className="btn btn-m" aria-expanded={open === tpl} onClick={() => toggle(s.id, tpl)}>
                  <Icon name="chat" size={18} />
                  {tpl === "pay" ? "ذكّرو بالخلاص" : "ابعث تذكير"}
                </button>
                {!s.paid && (
                  <button className="btn" onClick={() => void update("subscriptions", s.id, { paid: true }).then(() => toast("تسجّل: خلّص"), () => undefined)}>
                    <Icon name="check" size={18} />
                    خلّص
                  </button>
                )}
                {a && d >= 0 && (
                  <button className="btn" aria-expanded={open === "welcome"} onClick={() => toggle(s.id, "welcome")}>
                    <Icon name="lock" size={18} />
                    عاود ابعث الحساب
                  </button>
                )}
                {d >= 0 && (
                  <button className="btn" onClick={() => setMoving(s.id)}>
                    <Icon name="swap" size={18} />
                    {a ? "بدّلو الحساب" : "حطو في حساب"}
                  </button>
                )}
                <a className="btn" href={`#/add?edit=${s.id}`}>
                  <Icon name="edit" size={18} />
                  صحّح المعلومات
                </a>
                {d <= 0 && !s.closed_on && (
                  <button className="btn" onClick={() => void update("subscriptions", s.id, { closed_on: now }).then(() => toast("خرج من قائمة التذكير"), () => undefined)}>
                    <Icon name="x" size={18} />
                    ما يجددش
                  </button>
                )}
              </div>
              {open && (
                <div style={{ padding: 12, borderTop: "2px dashed var(--ink)" }}>
                  <MessageBox
                    key={open}
                    client={c}
                    initial={subMessage(open, data.settings, { client: c, product: s.product, end: s.end_date, account: a, profile: s.profile })}
                    onSent={open === "renew" || open === "ended" ? () => void update("subscriptions", s.id, { reminded_on: now }).catch(() => undefined) : undefined}
                  />
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="sec">
        <h2 style={{ fontSize: 18 }}>السجل</h2>
        <ol className="box divide" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {all.map((s, i) => {
            const isFirst = i === all.length - 1;
            const a = s.account_id ? accounts.get(s.account_id) : undefined;
            return (
              <li key={s.id} className="row" style={{ padding: 12, alignItems: "flex-start", gap: 12 }}>
                <span className="dot" style={{ marginTop: 5, background: TINT[s.product] ?? "var(--white)" }} />
                <div className="col grow">
                  <span className="small muted b">{fmtDayMonth(s.start_date)}</span>
                  <span className="b" style={{ fontSize: 14 }}>
                    {isFirst ? "أول شراء: " : renewalIds.has(s.id) ? "تجديد " : ""}
                    <span dir="ltr">{s.product}</span> {monthsLabel(s.months)}
                    {a ? ` · ${a.label}` : ""}
                    {s.profile ? ` · بروفايل ${s.profile}` : ""}
                    {s.price ? ` · ${money(s.price)}` : ""}
                  </span>
                </div>
                <button
                  className="btn-plain"
                  aria-label="امسح هذا الشراء"
                  onClick={() => {
                    if (confirm("تمسح هذا الشراء من السجل؟ إذا غلطت، يرجع من الإعدادات، «سجل التغييرات».")) void remove("subscriptions", s.id).then(() => toast("تمسح"), () => undefined);
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </li>
            );
          })}
          {all.length === 0 && <li className="pad small">ما كاين والو.</li>}
        </ol>
      </section>

      <section className="sec" style={{ paddingBottom: 24 }}>
        <div className="row between">
          <h2 style={{ fontSize: 18 }}>ملاحظة</h2>
          {!noteEdit && (
            <button className="btn-plain" onClick={() => setNoteEdit(true)}>
              <Icon name="edit" size={16} />
              بدّل
            </button>
          )}
        </div>
        {noteEdit ? (
          <div className="col" style={{ gap: 8 }}>
            <label className="small" htmlFor="cnote">
              ملاحظة على هذا الزبون
            </label>
            <textarea id="cnote" className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            <button
              className="btn btn-y"
              onClick={() => void update("clients", c.id, { note }).then(() => setNoteEdit(false))}
            >
              سجّل
            </button>
          </div>
        ) : (
          <p className="msg" style={{ background: "var(--white)", borderStyle: "dashed" }}>
            {c.note || "ما كاين حتى ملاحظة."}
          </p>
        )}
        <button
          className="btn-plain"
          style={{ alignSelf: "flex-start", color: "#b3261e" }}
          onClick={() => {
            if (confirm(`تمسح ${clientName(c)} وكل السجل تاعو؟ إذا غلطت، يرجع من الإعدادات، «سجل التغييرات».`))
              void remove("clients", c.id).then(() => {
                toast("تمسح الزبون");
                location.hash = "#/clients";
              });
          }}
        >
          <Icon name="trash" size={16} />
          امسح الزبون
        </button>
      </section>

      {renewing && <RenewSheet id={renewing} onClose={() => setRenewing(null)} />}
      {moving && <MoveSheet id={moving} onClose={() => setMoving(null)} />}
      {editing && <EditClient id={c.id} onClose={() => setEditing(false)} />}
      <Nav active="clients" />
    </div>
  );
}

function Cell({ label, value, side, last, ltr }: { label: string; value: string; side?: boolean; last?: boolean; ltr?: boolean }) {
  return (
    <div
      className="col"
      style={{
        padding: "10px 14px",
        borderBottom: last ? 0 : "2px solid var(--ink)",
        borderInlineStart: side ? "2px solid var(--ink)" : 0,
      }}
    >
      <span className="small muted">{label}</span>
      <span className="b" dir={ltr ? "ltr" : undefined} style={{ fontSize: 14, alignSelf: "flex-start", wordBreak: "break-word" }}>
        {value}
      </span>
    </div>
  );
}

function EditClient({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, update, toast } = useStore();
  const c = data.clients.find((x) => x.id === id)!;
  const [name, setName] = useState(c.name);
  const [phone, setPhone] = useState(c.phone);
  const [source, setSource] = useState(c.source || "Instagram");
  return (
    <Sheet title="معلومات الزبون" onClose={onClose}>
      <div className="field">
        <label htmlFor="ec-name">الاسم</label>
        <input id="ec-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="ec-phone">الرقم ولا حساب إنستغرام</label>
        <input id="ec-phone" className="input" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <fieldset>
        <legend className="legend">منين جا</legend>
        <Seg options={SOURCES.map((s) => ({ value: s, label: s }))} value={source} onChange={setSource} />
      </fieldset>
      <button
        className="btn btn-y btn-big"
        onClick={() =>
          void update("clients", id, { name: name.trim(), phone: normPhone(phone), source }).then(() => {
            toast("تسجّل");
            onClose();
          })
        }
      >
        سجّل
      </button>
    </Sheet>
  );
}

import { useMemo, useState, type ReactNode } from "react";
import { useStore } from "../lib/store";
import { daysLabel, fmtLong, fmtShort, monthsLabel, today } from "../lib/dates";
import {
  TINT,
  accountLife,
  clientName,
  count,
  currentSubs,
  daysLeft,
  devicesUsed,
  initial,
  isActive,
  money,
  moveDue,
  openSubs,
  subMessage,
  subWhere,
  toneOf,
} from "../lib/logic";
import { capacity } from "../lib/slots";
import { readDay } from "../lib/dayState";
import { displayPhone } from "../lib/phone";
import { contact } from "../lib/contact";
import { daysSinceBackup } from "../lib/backup";
import type { Account, Client, Sub } from "../lib/types";
import { MessageBox } from "../components";
import { MoveSheet, RenewSheet } from "../sheets";
import { Avatar, copyText, Icon, Logo, Nav, Phone, ProductChip, ToneChip } from "../ui";

type Tab = "week" | "ended";

/** A reminder nobody sent stays in the day's work this many days after the end. */
const LATE_DAYS = 3;

export function Home() {
  const { data, update, updateMany, toast } = useStore();
  const now = today();
  const [tab, setTab] = useState<Tab>("week");
  const [renewing, setRenewing] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);

  const v = useMemo(() => {
    const cur = currentSubs(data.subs);
    const rows = openSubs(data.subs).map((s) => ({ s, d: daysLeft(s, now) }));
    const before = data.settings.remind_before;
    const due = rows
      .filter((r) => (r.d >= 0 ? r.d <= before : r.d >= -LATE_DAYS && !r.s.reminded_on))
      .sort((a, b) => a.d - b.d || a.s.product.localeCompare(b.s.product));
    const week = rows.filter((r) => r.d > before && r.d <= 7).sort((a, b) => a.d - b.d);
    const dueIds = new Set(due.map((r) => r.s.id));
    const ended = rows.filter((r) => r.d < 0 && r.d >= -30 && !dueIds.has(r.s.id)).sort((a, b) => b.d - a.d);
    const active = cur.filter((s) => isActive(s, now));
    const accounts = data.accounts
      .filter((a) => !a.archived)
      .map((a) => {
        const life = accountLife(a, now);
        const inside = active.filter((s) => s.account_id === a.id);
        return { a, life, inside: inside.length, used: devicesUsed(a.id, cur, now), beyond: life ? inside.filter((s) => s.end_date > life.end).length : 0 };
      })
      // Fewest days left first; accounts with no activation day at the end.
      .sort((x, y) => (x.life?.left ?? 1e6) - (y.life?.left ?? 1e6) || x.a.product.localeCompare(y.a.product) || x.a.label.localeCompare(y.a.label, "ar", { numeric: true }));
    const evacuate = accounts.filter((x) => x.life && x.life.left <= 3 && x.beyond > 0);
    // Moved today, but the message with the new account was not sent yet.
    const unsent = data.accounts
      .map((a) => {
        const sent = readDay<string[]>("move-sent:" + a.id, []);
        return { a, n: readDay<string[]>("moved:" + a.id, []).filter((id) => !sent.includes(id) && data.subs.some((s) => s.id === id && s.account_id && s.account_id !== a.id)).length };
      })
      .filter((x) => x.n > 0 && !evacuate.some((e) => e.a.id === x.a.id));
    const leaving = new Set(evacuate.map((x) => x.a.id));
    // Those who sit in an account to empty are handled there, once.
    const moves = cur.filter((s) => moveDue(s, now) && !leaving.has(s.account_id ?? ""));
    const over = accounts.filter((x) => x.life && x.life.left < 0 && x.inside === 0);
    const shown = accounts.filter((x) => !over.includes(x));
    return {
      due,
      waiting: due.filter((r) => r.s.reminded_on !== now).length,
      week,
      ended,
      active: active.length,
      products: new Set(active.map((s) => s.product)).size,
      accounts: shown,
      evacuate,
      unsent,
      moves,
      over,
      unpaid: cur.filter((s) => !s.paid),
      noPrice: data.subs.filter((s) => s.price == null).length,
      room: capacity(data, now).filter((c) => c.devices > 0),
    };
  }, [data, now]);

  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const backupAge = data.subs.length > 0 ? daysSinceBackup(now) : 0;
  const tasks = v.waiting + v.evacuate.length + v.unsent.length + v.moves.length;
  const freeProfiles = v.room.reduce((n, c) => n + c.profiles, 0);
  const show = (t: Tab) => {
    setTab(t);
    document.getElementById("lists")?.scrollIntoView({ behavior: "smooth" });
  };
  const row = (s: Sub, d: number) => (
    <Reminder
      key={s.id}
      sub={s}
      days={d}
      now={now}
      client={clients.get(s.client_id)}
      account={s.account_id ? accounts.get(s.account_id) : undefined}
      where={subWhere(s, accounts)}
      onRenew={() => setRenewing(s.id)}
      onSent={() => void update("subscriptions", s.id, { reminded_on: now }).catch(() => undefined)}
      onClose={() => void update("subscriptions", s.id, { closed_on: now }).then(() => toast("خرج من القائمة. تلقاه في البطاقة تاعو"), () => undefined)}
    />
  );

  return (
    <div className="app">
      <header className="hdr" style={{ gap: 18, paddingBottom: 22 }}>
        <div className="row between">
          <div className="row">
            <Logo />
            <div className="col">
              <span dir="ltr" className="wordmark">
                DigiStore
              </span>
              <span className="small b">متتبّع الاشتراكات</span>
            </div>
          </div>
          <a className="btn icon" aria-label="ابحث على زبون" href="#/clients?search=1">
            <Icon name="search" size={22} />
          </a>
        </div>
        <div className="col" style={{ gap: 6 }}>
          <span className="small b">{fmtLong(now)}</span>
          <h1 style={{ fontSize: 28, lineHeight: 1.4 }}>
            {tasks > 0 ? (
              <>
                اليوم عندك <span className="mark">{tasks === 1 ? "حاجة وحدة" : tasks === 2 ? "زوج حوايج" : `${tasks} حوايج`}</span> تديرهم
              </>
            ) : (
              <>
                اليوم <span className="mark">كلش مريقل</span>
              </>
            )}
          </h1>
        </div>
      </header>

      <section className="sec" aria-label="الأرقام">
        <div className="stats">
          <a className="stat" style={{ background: "var(--mint)" }} href="#/clients">
            <span className="b" style={{ fontSize: 13 }}>
              نشطين
            </span>
            <span className="n">{v.active}</span>
            <span className="small">في {v.products} اشتراكات</span>
          </a>
          <button className="stat" style={{ background: "var(--yellow)" }} onClick={() => show("week")}>
            <span className="b" style={{ fontSize: 13 }}>
              يكمّلو هذا الأسبوع
            </span>
            <span className="n">{v.week.length + v.due.filter((r) => r.d >= 0).length}</span>
            <span className="small">منهم اليوم {v.due.filter((r) => r.d === 0).length}</span>
          </button>
          <button className="stat dark" style={{ boxShadow: "4px 4px 0 var(--mint)" }} onClick={() => show("ended")}>
            <span className="b" style={{ fontSize: 13 }}>
              كمّلو وما جدّدوش
            </span>
            <span className="n">{v.ended.length + v.due.filter((r) => r.d < 0).length}</span>
            <span className="small">آخر 30 يوم</span>
          </button>
          <button className="stat" style={{ background: "var(--sky)" }} onClick={() => document.getElementById("room")?.scrollIntoView({ behavior: "smooth" })}>
            <span className="b" style={{ fontSize: 13 }}>
              بروفايلات فارغين
            </span>
            <span className="n">{freeProfiles}</span>
            <span className="small">تقدر تبيعهم دروك</span>
          </button>
        </div>
      </section>

      <section className="sec" aria-label="خدمة اليوم">
        <h2 style={{ fontSize: 22 }}>خدمة اليوم</h2>
        {tasks === 0 && v.due.length === 0 && <div className="empty">ما كاين والو لازم يندار اليوم.</div>}

        {v.evacuate.map(({ a, life, beyond }) => (
          <a key={a.id} href={`#/move/${a.id}`} className="box pad row" style={{ background: "var(--coral)" }}>
            <span className="avatar" style={{ width: 44, height: 44, background: "var(--white)" }}>
              <Icon name="swap" size={22} />
            </span>
            <span className="col grow">
              <span className="b" style={{ fontSize: 16 }}>
                انقل {beyond === 1 ? "زبون واحد" : `${beyond} زبائن`} من {a.label}
              </span>
              <span className="small">
                <span dir="ltr">{a.product}</span> · الحساب {life!.left < 0 ? `كمّل ${fmtShort(life!.end)}` : life!.left === 0 ? "يكمّل اليوم" : `يكمّل ${fmtShort(life!.end)}`}، وهوما مازال عندهم الوقت
              </span>
            </span>
            <Icon name="chevron" />
          </a>
        ))}

        {v.unsent.map(({ a, n }) => (
          <a key={a.id} href={`#/move/${a.id}`} className="box pad row" style={{ background: "var(--lilac)" }}>
            <span className="avatar" style={{ width: 44, height: 44, background: "var(--white)" }}>
              <Icon name="chat" size={22} />
            </span>
            <span className="col grow">
              <span className="b" style={{ fontSize: 16 }}>
                مازال {n === 1 ? "رسالة وحدة" : `${n} رسائل`} ما تبعثتش
              </span>
              <span className="small">بدّلتلهم الحساب من {a.label}، وما عندهمش الجديد مازال</span>
            </span>
            <Icon name="chevron" />
          </a>
        ))}

        {v.due.map(({ s, d }) => row(s, d))}

        {v.moves.map((s) => {
          const c = clients.get(s.client_id);
          return (
            <button key={s.id} type="button" className="box pad row" style={{ textAlign: "start", cursor: "pointer" }} onClick={() => setMoving(s.id)}>
              <span className="avatar" style={{ width: 44, height: 44, background: "var(--lilac)" }}>
                <Icon name="swap" size={22} />
              </span>
              <span className="col grow">
                <span className="b" style={{ fontSize: 16 }}>
                  بدّل حساب {clientName(c)}
                </span>
                <span className="small muted">
                  <span dir="ltr">{s.product}</span> {monthsLabel(s.months)} · بدا الشهر {moveDue(s, now)!.month} · {subWhere(s, accounts)}
                </span>
              </span>
              <Icon name="chevron" />
            </button>
          );
        })}
      </section>

      {(v.unpaid.length > 0 || v.over.length > 0 || v.noPrice > 0 || backupAge > 14) && (
        <section className="sec" aria-label="ترتيب">
          <h2 style={{ fontSize: 22 }}>كي تكون فارغ</h2>
          <div className="box divide">
            {v.unpaid.length > 0 && (
              <Chore href="#/money" icon="cash" bg="var(--coral)" title={v.unpaid.length === 1 ? "واحد ما خلّصش" : `${v.unpaid.length} ما خلّصوش`} sub={`${money(v.unpaid.reduce((n, s) => n + (s.price ?? 0), 0))} مازال عندهم`} />
            )}
            {v.over.length > 0 && (
              <Chore
                icon="folder"
                bg="var(--ink)"
                title={v.over.length === 1 ? "حساب كمّل وما فيه حتى واحد" : `${v.over.length} حسابات كمّلو وما فيهم حتى واحد`}
                sub={v.over.map((x) => x.a.label).join("، ") + " · خبّيهم، السجل يبقى"}
                action={
                  <button
                    className="btn"
                    onClick={() => {
                      if (confirm(`نخبّيو ${v.over.map((x) => `${x.a.product} ${x.a.label}`).join("، ")}؟ السجل يبقى، وتقدر ترجّعهم من «سجل التغييرات».`))
                        void updateMany("accounts", v.over.map((x) => x.a.id), { archived: true }).then(() => toast("تخبّاو"), () => undefined);
                    }}
                  >
                    خبّيهم
                  </button>
                }
              />
            )}
            {v.noPrice > 0 && <Chore href="#/money?fill=1" icon="tag" bg="var(--yellow)" title={`${count(v.noPrice, "بيعة وحدة", "بيعات", "بيعة")} بلا سعر`} sub="بلاهم الربح يطلع ناقص. عمّرهم في دقيقة" />}
            {backupAge > 14 && (
              <Chore href="#/settings" icon="download" bg="var(--mint)" title={backupAge === Infinity ? "ما كاين حتى نسخة في هذا الجهاز" : `آخر نسخة في جهازك من ${backupAge} يوم`} sub="قاعدة البيانات تدير نسختها وحدها كل يوم، هذي ليك انت" />
            )}
          </div>
        </section>
      )}

      {v.room.length > 0 && (
        <section className="sec" id="room" aria-label="البلاصة الفارغة">
          <h2 style={{ fontSize: 22 }}>واش تقدر تبيع دروك</h2>
          <div className="box divide">
            {v.room.map((c) => (
              <a key={c.product} href={`#/add?product=${encodeURIComponent(c.product)}`} className="row" style={{ minHeight: 56, padding: "8px 12px" }}>
                <ProductChip product={c.product} />
                <span className="col grow">
                  <span className="b" style={{ fontSize: 14 }}>
                    {c.profiles > 0 ? (c.profiles === 1 ? "بروفايل فارغ" : `${c.profiles} بروفايلات فارغين`) : "ما كاين حتى بروفايل فارغ"}
                  </span>
                  <span className="small muted">باقي بلاصة لـ {count(c.devices, "جهاز واحد", "أجهزة", "جهاز")} في المجموع</span>
                </span>
                <span className="chip" style={{ background: "var(--yellow)" }}>
                  + بيع
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {v.accounts.length > 0 && (
        <section className="sec" aria-label="الحسابات">
          <div className="row between" style={{ alignItems: "baseline" }}>
            <h2 style={{ fontSize: 22 }}>الحسابات</h2>
            <span className="small b">شحال باقي لكل حساب</span>
          </div>
          <div className="box divide">
            {v.accounts.map(({ a, life, used }) => {
              const tone = life ? toneOf(life.left) : null;
              return (
                <a key={a.id} href={`#/account/${a.id}`} className="row" style={{ minHeight: 60, padding: "8px 12px" }}>
                  <ProductChip product={a.product} small />
                  <div className="col grow" style={{ gap: 4 }}>
                    <span className="row b" style={{ fontSize: 15, gap: 6 }}>
                      {a.label}
                      <span className="chip" style={{ fontSize: 11, padding: "0 6px", borderWidth: 1.5, background: used > a.device_limit ? "var(--coral)" : "var(--white)" }}>
                        أجهزة <span dir="ltr">{used}/{a.device_limit}</span>
                      </span>
                    </span>
                    {life ? (
                      <>
                        <div className="bar" aria-hidden="true" style={{ height: 8 }}>
                          <span style={{ width: `${(life.passed / life.total) * 100}%` }} />
                        </div>
                        <span className="small muted">
                          {life.left < 0 ? "كمّل" : "يكمّل"} {fmtShort(life.end)}
                        </span>
                      </>
                    ) : (
                      <span className="small muted">ما كاينش نهار التفعيل</span>
                    )}
                  </div>
                  {life && tone ? (
                    <ToneChip tone={tone}>{daysLabel(life.left)}</ToneChip>
                  ) : (
                    <span className="chip" style={{ background: "var(--yellow)" }}>
                      حط التاريخ
                    </span>
                  )}
                </a>
              );
            })}
          </div>
        </section>
      )}

      <section className="sec" id="lists" aria-label="اللي جايين واللي كمّلو" style={{ paddingBottom: 24 }}>
        <div className="seg">
          <button type="button" aria-pressed={tab === "week"} onClick={() => setTab("week")}>
            جايين هذا الأسبوع · {v.week.length}
          </button>
          <button type="button" aria-pressed={tab === "ended"} onClick={() => setTab("ended")}>
            كمّلو وما جدّدوش · {v.ended.length}
          </button>
        </div>
        {(tab === "week" ? v.week : v.ended).length === 0 && <div className="empty">{tab === "week" ? "ما كاين حتى واحد يكمّل هذا الأسبوع." : "ما كاين حتى واحد كمّل وما جدّدش."}</div>}
        {(tab === "week" ? v.week : v.ended).map(({ s, d }) => row(s, d))}
        {tab === "ended" && v.ended.length > 0 && (
          <span className="small muted" style={{ lineHeight: 1.6 }}>
            اللي قالك ما نجددش، اضغط «ما يجددش»: يروح من هنا، ويبقى في البطاقة تاعو.
          </span>
        )}
      </section>

      {renewing && <RenewSheet id={renewing} onClose={() => setRenewing(null)} />}
      {moving && <MoveSheet id={moving} onClose={() => setMoving(null)} />}
      <Nav active="home" />
    </div>
  );
}

/** One client whose subscription ends or ended: remind, renew, or close. */
function Reminder({
  sub: s,
  days: d,
  client: c,
  account,
  where,
  now,
  onRenew,
  onClose,
  onSent,
}: {
  sub: Sub;
  days: number;
  client?: Client;
  account?: Account;
  where: string;
  now: string;
  onRenew: () => void;
  onClose: () => void;
  onSent: () => void;
}) {
  const { data, toast } = useStore();
  const [open, setOpen] = useState(false);
  const text = subMessage(d < 0 ? "ended" : "renew", data.settings, { client: c, product: s.product, end: s.end_date, account, profile: s.profile });
  const target = contact(c, text);
  const sentToday = s.reminded_on === now;
  return (
    <article className="box pad col" style={{ gap: 10 }}>
      <div className="row">
        <Avatar letter={initial(c)} bg={TINT[s.product] ?? "var(--white)"} />
        <div className="col grow">
          <a href={`#/client/${s.client_id}`} className="b" style={{ fontSize: 16 }}>
            {clientName(c)}
          </a>
          <Phone value={c?.name ? displayPhone(c.phone) : ""} className="small muted" />
        </div>
        <ProductChip product={s.product} />
      </div>
      <div className="col">
        <span className="row b wrap" style={{ gap: 6, fontSize: 14 }}>
          <span className="dot" style={{ background: d < 0 ? "var(--ink)" : d === 0 ? "var(--coral)" : "var(--yellow)" }} />
          {d === 0 ? "يكمّل اليوم" : daysLabel(d)} · {fmtShort(s.end_date)}
          {s.reminded_on && (
            <span className="chip" style={{ background: "var(--mint)", fontSize: 11, padding: "0 6px" }}>
              ✓ تفكّر {sentToday ? "اليوم" : fmtShort(s.reminded_on)}
            </span>
          )}
        </span>
        <span className="small muted">
          {[monthsLabel(s.months), where, s.devices > 1 ? `×${s.devices} أجهزة` : "", s.price ? money(s.price) : ""].filter(Boolean).join(" · ")}
        </span>
      </div>
      <div className="grid2">
        {target ? (
          <a
            className={"btn " + (sentToday ? "" : "btn-m")}
            href={target.href}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              if (target.copyFirst) void copyText(text);
              onSent();
            }}
          >
            <Icon name="chat" size={18} />
            {sentToday ? "عاود فكّرو" : "فكّرو"}
          </a>
        ) : (
          <button className="btn btn-m" onClick={() => void copyText(text).then((ok) => (ok ? (toast("تنسخت الرسالة"), onSent()) : toast("ما قدرتش ننسخ")))}>
            <Icon name="copy" size={18} />
            انسخ الرسالة
          </button>
        )}
        <button className="btn btn-y" onClick={onRenew}>
          <Icon name="refresh" size={18} />
          جدّد
        </button>
      </div>
      <div className="row between" style={{ margin: "-6px 0" }}>
        <button className="btn-plain" style={{ paddingInline: 0 }} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="edit" size={15} />
          شوف الرسالة
        </button>
        {d <= 0 && (
          <button className="btn-plain" style={{ paddingInline: 0 }} onClick={onClose}>
            <Icon name="x" size={15} />
            ما يجددش
          </button>
        )}
      </div>
      {open && (
        <div style={{ paddingTop: 12, borderTop: "2px dashed var(--ink)" }}>
          <MessageBox client={c} initial={text} onSent={onSent} />
        </div>
      )}
    </article>
  );
}

function Chore({ href, icon, bg, title, sub, action }: { href?: string; icon: string; bg: string; title: string; sub: string; action?: ReactNode }) {
  const inner = (
    <>
      <span className="avatar" style={{ width: 40, height: 40, background: bg, color: bg === "var(--ink)" ? "var(--yellow)" : "var(--ink)" }}>
        <Icon name={icon} size={20} />
      </span>
      <span className="col grow">
        <span className="b" style={{ fontSize: 15 }}>
          {title}
        </span>
        <span className="small muted">{sub}</span>
      </span>
      {action ?? <Icon name="chevron" />}
    </>
  );
  const style = { minHeight: 60, padding: "8px 12px" };
  return href ? (
    <a href={href} className="row" style={style}>
      {inner}
    </a>
  ) : (
    <div className="row" style={style}>
      {inner}
    </div>
  );
}

import { useMemo, useState } from "react";
import { useStore } from "../lib/store";
import { addDays, daysLabel, diffDays, endFor, fmtLong, fmtShort, monthsLabel, today } from "../lib/dates";
import { PAY_METHODS, SOURCES, accountEnd, accountEnded, accountLife, clientName, currentSubs, daysLeft, devicesUsed, freeSlots, isActive, listPrice, money, newAccountShape, nextLabel, productsOf, profileUse, renewalId, subMessage, uid } from "../lib/logic";
import { parsePaste, pasteIsEmpty } from "../lib/paste";
import { displayPhone, normPhone, samePhone } from "../lib/phone";
import { contact } from "../lib/contact";
import type { Account, Client, Sub } from "../lib/types";
import { AccountForm } from "../components";
import { toPrice } from "../sheets";
import { copyText, Icon, Seg } from "../ui";

// auto = may be preselected. A shared profile or an account that is over at the supplier is his own choice, never ours.
type Slot = { account_id: string | null; profile: number | null; label: string; sub: string; tag: string; auto: boolean };

export function AddSale({ query }: { query: URLSearchParams }) {
  const { data, add, update, toast } = useStore();
  const now = today();

  const editSub = data.subs.find((s) => s.id === query.get("edit"));
  const renewSub = data.subs.find((s) => s.id === query.get("renew"));
  const base = editSub ?? renewSub;
  const fixedClient = data.clients.find((c) => c.id === (base?.client_id ?? query.get("client")));

  const [phone, setPhone] = useState(fixedClient ? displayPhone(fixedClient.phone) : query.get("phone") ?? "");
  const known: Client | undefined = useMemo(() => {
    if (fixedClient) return fixedClient;
    const p = normPhone(phone);
    if (p.length < 4) return undefined;
    return data.clients.find((c) => samePhone(c.phone, p));
  }, [phone, fixedClient, data.clients]);

  const [name, setName] = useState<string | null>(null);
  const [product, setProduct] = useState(base?.product ?? query.get("product") ?? "Netflix");
  const [months, setMonths] = useState(base?.months ?? 1);
  const renewStart = renewSub ? (renewSub.end_date > now ? renewSub.end_date : now) : null;
  const initialStart = editSub?.start_date ?? renewStart ?? now;
  const [startMode, setStartMode] = useState<"today" | "yesterday" | "custom">(
    initialStart === now ? "today" : initialStart === addDays(now, -1) ? "yesterday" : "custom",
  );
  const [customDate, setCustomDate] = useState(initialStart);
  const baseAccount = base?.account_id ? data.accounts.find((a) => a.id === base.account_id) : undefined;
  // A renewal does not go back into an account that is over at the supplier.
  const baseGone = !editSub && !!baseAccount && (baseAccount.archived || accountEnded(baseAccount, now));
  // A place asked for by a link or by a pasted message.
  const [wanted, setWanted] = useState<{ account: string; profile: number | null } | null>(
    query.get("account") ? { account: query.get("account")!, profile: Number(query.get("profile")) || null } : null,
  );
  // An account that is not in the app yet: saved together with the sale.
  const [fresh, setFresh] = useState<{ email: string; password: string; profile: number | null; cost: string } | null>(null);
  const [accountForm, setAccountForm] = useState(false);
  const [paste, setPaste] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteInfo, setPasteInfo] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [allProducts, setAllProducts] = useState(false);
  const [slotKey, setSlotKey] = useState<string | null>(
    base && baseGone ? null : base ? `${base.account_id ?? ""}|${base.profile ?? ""}` : query.get("account") ? `${query.get("account")}|${query.get("profile") ?? ""}` : null,
  );
  const [devices, setDevices] = useState(base?.devices ?? 1);
  const [pay, setPay] = useState(base?.pay_method || "BaridiMob");
  // null = not touched: the usual price is shown and saved.
  const [price, setPrice] = useState<string | null>(null);
  const [paid, setPaid] = useState(editSub ? editSub.paid : true);
  const [source, setSource] = useState<string | null>(null);
  const [note, setNote] = useState(editSub?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const nameValue = name ?? known?.name ?? "";
  const sourceValue = source ?? known?.source ?? "Instagram";
  const start = startMode === "today" ? now : startMode === "yesterday" ? addDays(now, -1) : customDate || now;
  const end = endFor(start, months);
  const left = diffDays(now, end);

  const accountsFor = data.accounts.filter((a) => a.product === product && !a.archived);
  const knownCurrent = known ? currentSubs(data.subs).find((s) => s.client_id === known.id && s.product === product) : undefined;
  // Who else is in a profile right now (the client being edited or renewed does not count).
  const cur = useMemo(() => currentSubs(data.subs), [data.subs]);
  const othersIn = (accountId: string | null, profile: number | null): string[] => {
    if (!accountId || profile == null) return [];
    const acc = data.accounts.find((a) => a.id === accountId);
    if (!acc) return [];
    const byId = new Map(data.clients.map((c) => [c.id, c]));
    return (profileUse(acc, cur, now).get(profile) ?? [])
      .filter((s) => s.client_id !== base?.client_id && s.client_id !== known?.id)
      .map((s) => clientName(byId.get(s.client_id)));
  };
  const slots: Slot[] = useMemo(() => {
    if (accountsFor.length === 0) return [];
    const out: Slot[] = [];
    const accs = new Map(data.accounts.map((a) => [a.id, a]));
    const life = (a: Account) => {
      const l = accountLife(a, now);
      return !l ? "" : l.left < 0 ? ` · كمّل عند المورّد ${fmtShort(l.end)}` : ` · ${l.left <= 1 ? "الحساب يكمّل " : ""}${daysLabel(l.left)}`;
    };
    const same = base?.account_id ? base : knownCurrent?.account_id ? knownCurrent : undefined;
    const sameAccount = same?.account_id ? accs.get(same.account_id) : undefined;
    const sameSlot = (auto: boolean, tag: string): Slot => ({
      account_id: sameAccount!.id,
      profile: same!.profile,
      label: editSub ? "البلاصة تاعو دروك" : "نفس البروفايل تاعو",
      sub: `${sameAccount!.label}${same!.profile ? ` · بروفايل ${same!.profile}` : ""}${life(sameAccount!)}`,
      tag,
      auto,
    });
    const sameUsable = !!sameAccount && (!!editSub || (!sameAccount.archived && !accountEnded(sameAccount, now)));
    // A client far from his end who buys again most likely wants a second profile, not the same one.
    const sameFirst = sameUsable && (!!base || daysLeft(same!, now) <= 7);
    if (sameFirst) out.push(sameSlot(true, "مقترح"));
    const q = wanted?.account;
    const qp = wanted?.profile ?? null;
    if (q && accs.get(q)?.product === product && !out.some((o) => o.account_id === q && o.profile === qp)) {
      const others = othersIn(q, qp);
      out.push({
        account_id: q,
        profile: qp,
        label: "البروفايل اللي اخترت",
        sub: `${accs.get(q)!.label} ${qp ? ` · بروفايل ${qp}` : ""}${others.length ? ` · مع ${others.join("، ")}` : ""}${life(accs.get(q)!)}`,
        tag: others.length ? "مشترك" : "فارغ",
        auto: true,
      });
    }
    for (const f of freeSlots(product, data, now)) {
      if (out.some((o) => o.account_id === f.account.id && o.profile === f.profile)) continue;
      out.push({
        account_id: f.account.id,
        profile: f.profile,
        label: out.length === 0 ? "أول بروفايل فارغ" : "بروفايل فارغ",
        sub: `${f.account.label} · بروفايل ${f.profile}${life(f.account)}`,
        tag: out.length === 0 ? "مقترح" : "فارغ",
        auto: true,
      });
    }
    if (sameUsable && !sameFirst && !out.some((o) => o.account_id === same!.account_id && o.profile === same!.profile)) out.push(sameSlot(false, "تاعو"));
    // Profiles that already have someone: another client can share them.
    for (const a of accountsFor.slice().sort((x, y) => x.label.localeCompare(y.label, "ar", { numeric: true }))) {
      for (let p = 1; p <= a.profiles; p++) {
        if (out.some((o) => o.account_id === a.id && o.profile === p)) continue;
        const others = othersIn(a.id, p);
        if (others.length === 0) continue;
        out.push({ account_id: a.id, profile: p, label: "بروفايل مشترك", sub: `${a.label} · بروفايل ${p} · مع ${others.join("، ")}${life(a)}`, tag: "مشترك", auto: false });
      }
    }
    // Accounts that are over at the supplier stay reachable, last and marked.
    for (const f of freeSlots(product, data, now, null, true)) {
      if (out.some((o) => o.account_id === f.account.id && o.profile === f.profile)) continue;
      out.push({ account_id: f.account.id, profile: f.profile, label: "حساب كمّل", sub: `${f.account.label} · بروفايل ${f.profile}${life(f.account)}`, tag: "كمّل", auto: false });
    }
    out.push({ account_id: null, profile: null, label: "بلا حساب", sub: "تختارو مبعد", tag: "", auto: true });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, data, known?.id, wanted]);

  const slot = fresh ? undefined : slots.find((s) => `${s.account_id ?? ""}|${s.profile ?? ""}` === slotKey) ?? slots.find((s) => s.auto);
  const account = slot?.account_id ? data.accounts.find((a) => a.id === slot.account_id) : undefined;
  const sharedWith = slot ? othersIn(slot.account_id, slot.profile) : [];
  // Devices on the account once this sale is saved (the sub being edited or renewed is replaced, not added).
  const devicesAfter = account
    ? devicesUsed(account.id, cur, now) - (base && base.account_id === account.id && cur.includes(base) && isActive(base, now) ? base.devices : 0) + devices
    : 0;
  const accountOver = !!account && accountEnded(account, now);
  const monthOptions = [...new Set([1, 3, 6, 12, months])].sort((a, b) => a - b);

  const usual = renewSub && months === renewSub.months && renewSub.price != null ? renewSub.price : listPrice(data.settings, product, months, devices);
  const priceText = price ?? (editSub ? (editSub.price != null ? String(editSub.price) : "") : usual != null ? String(usual) : "");
  const products = productsOf(data);
  const shownProducts = [...new Set([...products.used, ...(allProducts ? products.rest : []), product])];
  // The same sale twice on one day is nearly always a mistake; two profiles on purpose are possible.
  const twin = !editSub && !!known && data.subs.find((s) => s.client_id === known.id && s.product === product && s.start_date === start);
  const freshShape = newAccountShape(data, product);

  function readPaste(text: string) {
    setPaste(text);
    if (!text.trim()) return setPasteInfo(null);
    const p = parsePaste(text, data.accounts);
    if (pasteIsEmpty(p)) return setPasteInfo({ ok: false, lines: ["ما لقيت حتى رقم ولا اشتراك ولا إيميل في هذا النص."] });
    const lines: string[] = [];
    if (p.phone && !fixedClient) {
      setPhone(displayPhone(p.phone));
      lines.push(`الزبون: ${displayPhone(p.phone)}`);
    }
    const prod = p.product ?? product;
    if (p.product) {
      setProduct(p.product);
      lines.push(`الاشتراك: ${p.product}`);
    }
    if (p.months) {
      setMonths(p.months);
      lines.push(`المدة: ${monthsLabel(p.months)}`);
    }
    if (p.price != null) {
      setPrice(String(p.price));
      lines.push(`السعر: ${money(p.price)}`);
    }
    if (p.account) {
      setFresh(null);
      setWanted({ account: p.account.id, profile: p.profile });
      setSlotKey(`${p.account.id}|${p.profile ?? ""}`);
      lines.push(`الحساب: ${p.account.label}${p.profile ? ` · بروفايل ${p.profile}` : " · اختار البروفايل"}${p.account.archived ? " (مخبي)" : ""}`);
    } else if (p.email) {
      setFresh({ email: p.email, password: p.password, profile: p.profile, cost: "" });
      lines.push(`حساب جديد ما كاينش في البرنامج: ${p.email}`);
    } else if (p.product && p.product !== product) {
      setSlotKey(null);
      setFresh(null);
    }
    if (p.others.length) lines.push(`كاين تاني في الرسالة: ${p.others.join("، ")}. سجّل كل واحد وحدو${prod ? `، هذي بيعة ${prod}` : ""}.`);
    setPasteInfo({ ok: true, lines });
  }

  async function pasteNow() {
    setPasteOpen(true);
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) readPaste(t);
    } catch {
      /* not allowed: he pastes in the box himself */
    }
  }

  const freshAccount: Account | undefined = fresh
    ? {
        id: "new",
        product,
        label: nextLabel(data.accounts, product),
        email: fresh.email,
        password: fresh.password,
        profiles: Math.max(freshShape.profiles, fresh.profile ?? 1),
        device_limit: freshShape.device_limit,
        supplier_end: accountEnd(now, 30),
        note: "",
        archived: false,
        created_at: "",
        activated_on: now,
        days: 30,
      }
    : undefined;
  const welcome = subMessage("welcome", data.settings, {
    name: nameValue,
    product,
    end,
    account: freshAccount ?? account,
    profile: fresh ? fresh.profile : slot?.profile,
  });
  const welcomeTarget = contact(known ?? ({ phone: normPhone(phone) } as Client), welcome);

  async function save(): Promise<string | null> {
    setErr("");
    const p = normPhone(phone);
    if (!known && !p && !nameValue.trim()) {
      setErr("اكتب الرقم ولا الاسم على الأقل.");
      return null;
    }
    setBusy(true);
    try {
      let clientId = known?.id;
      if (!clientId) {
        clientId = uid();
        await add("clients", [
          { id: clientId, phone: p, name: nameValue.trim(), source: sourceValue, note: "", created_at: new Date().toISOString() },
        ]);
      } else if ((name != null && name.trim() !== known!.name) || (source != null && source !== known!.source)) {
        await update("clients", clientId, { name: nameValue.trim(), source: sourceValue });
      }
      let accountId = slot?.account_id ?? null;
      let profile = slot?.profile ?? null;
      if (fresh && freshAccount) {
        accountId = uid();
        profile = fresh.profile ?? (freshAccount.profiles === 1 ? 1 : null);
        const created_at = new Date().toISOString();
        await add("accounts", [{ ...freshAccount, id: accountId, created_at }]);
        const cost = toPrice(fresh.cost);
        if (cost) await add("expenses", [{ id: uid(), date: now, amount: cost, account_id: accountId, note: `شراء ${freshAccount.label}`, created_at }]);
        // If the sale itself fails now, a second press must not make the account twice.
        setFresh(null);
        setWanted({ account: accountId, profile });
        setSlotKey(`${accountId}|${profile ?? ""}`);
      }
      const linked = renewSub ? renewalId(renewSub.id) : null;
      const newId = linked && !data.subs.some((s) => s.id === linked) ? linked : uid();
      const row: Omit<Sub, "id" | "created_at" | "last_move"> = {
        client_id: clientId,
        product,
        months,
        start_date: start,
        end_date: end,
        account_id: accountId,
        profile,
        devices,
        price: toPrice(priceText),
        paid,
        pay_method: pay,
        note,
      };
      if (editSub) await update("subscriptions", editSub.id, row);
      else await add("subscriptions", [{ ...row, id: newId, last_move: null, created_at: new Date().toISOString() }]);
      toast(editSub ? "تسجّل التبديل" : "تسجّل البيع");
      return clientId;
    } catch {
      return null;
    } finally {
      setBusy(false);
    }
  }

  const title = editSub ? "بدّل الاشتراك" : renewSub ? "تجديد" : "بيع جديد";

  return (
    <div className="app">
      <header className="hdr" style={{ gap: 8 }}>
        <div className="row between">
          <h1>{title}</h1>
          <a className="btn icon" aria-label="سكّر" href={fixedClient ? `#/client/${fixedClient.id}` : "#/"}>
            <Icon name="x" stroke={2.6} />
          </a>
        </div>
        <p className="b" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
          {base ? "تاريخ النهاية يتحسب وحدو: 30 يوم لكل شهر." : "كوبيي الطلبية ولا الرسالة من واتساب، والبرنامج يعمّر وحدو. ولا عمّر بيدك."}
        </p>
        {!base && (
          <button type="button" className="btn btn-m" style={{ minHeight: 52 }} onClick={() => void pasteNow()}>
            <Icon name="copy" size={18} />
            الصق من واتساب
          </button>
        )}
      </header>

      {!base && pasteOpen && (
        <section className="sec" aria-label="الصق من واتساب" style={{ gap: 8 }}>
          <label className="small b" htmlFor="paste">
            الصق هنا: طلبية الزبون، الرقم، ولا الرسالة اللي بعثتلو فيها الإيميل
          </label>
          <textarea id="paste" className="input" rows={3} dir="auto" value={paste} onChange={(e) => readPaste(e.target.value)} />
          {pasteInfo && (
            <div className="col small b" role="status" style={{ gap: 4, padding: "10px 12px", border: "2px solid var(--ink)", background: pasteInfo.ok ? "var(--mint)" : "var(--coral)", lineHeight: 1.6, overflowWrap: "anywhere" }}>
              {pasteInfo.ok && <span className="bb">عمّرنا هذا، شوفو قبل ما تسجّل:</span>}
              {pasteInfo.lines.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </div>
          )}
        </section>
      )}

      <form className="sec" style={{ gap: 18 }} onSubmit={(e) => e.preventDefault()}>
        <div className="field">
          <label htmlFor="phone">رقم الهاتف ولا حساب إنستغرام</label>
          <input
            id="phone"
            className="input"
            type="text"
            inputMode="tel"
            dir="ltr"
            style={{ textAlign: "right", fontSize: 17, fontWeight: 800, boxShadow: "4px 4px 0 var(--ink)" }}
            placeholder="0661 00 12 34 ولا @instagram"
            value={phone}
            disabled={!!fixedClient}
            onChange={(e) => setPhone(e.target.value)}
          />
          {known && !fixedClient && (
            <div className="row" style={{ marginTop: 6, padding: "10px 12px", background: "var(--mint)", border: "2px solid var(--ink)" }}>
              <Icon name="check" stroke={2.6} />
              <span className="grow b" style={{ fontSize: 13, lineHeight: 1.6 }}>
                زبون قديم: {clientName(known)}.
                {knownCurrent ? ` عندو ${knownCurrent.product} ${diffDays(now, knownCurrent.end_date) >= 0 ? "يكمّل" : "كمّل"} ${fmtShort(knownCurrent.end_date)}.` : ""} عمّرنا معلوماتو.
              </span>
              <a className="btn" href={`#/client/${known.id}`} style={{ minHeight: 44, fontSize: 12 }}>
                البطاقة
              </a>
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="name">
            الاسم <span className="muted b">(اختياري)</span>
          </label>
          <input id="name" className="input" value={nameValue} onChange={(e) => setName(e.target.value)} placeholder="مثلاً ياسين" />
        </div>

        <fieldset>
          <legend className="legend">الاشتراك</legend>
          <div className="grid3">
            {shownProducts.map((p) => (
              <button
                key={p}
                type="button"
                className="btn"
                dir="ltr"
                aria-pressed={p === product}
                style={{ minHeight: 48, padding: "4px 6px", fontSize: 13, fontWeight: 800, lineHeight: 1.2, ...(p === product ? { background: "var(--ink)", color: "var(--yellow)" } : {}) }}
                onClick={() => {
                  setProduct(p);
                  setSlotKey(null);
                  setPrice(null);
                }}
              >
                {p}
              </button>
            ))}
            {!allProducts && (
              <button type="button" className="btn" style={{ minHeight: 48, padding: "4px 6px", fontSize: 13, borderStyle: "dashed", boxShadow: "none" }} onClick={() => setAllProducts(true)}>
                <Icon name="plus" size={16} />
                آخر
              </button>
            )}
          </div>
          {allProducts && (
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="other" className="small muted">
                ما لقيتوش؟ اكتب الاسم
              </label>
              <input
                id="other"
                className="input"
                dir="auto"
                placeholder="مثلاً Duolingo"
                onChange={(e) => {
                  setProduct(e.target.value.trim() || "Netflix");
                  setSlotKey(null);
                  setPrice(null);
                }}
              />
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="legend">المدة</legend>
          <Seg options={monthOptions.map((m) => ({ value: m, label: monthsLabel(m) }))} value={months} onChange={(m) => (setMonths(m), setPrice(null))} />
        </fieldset>

        <fieldset>
          <legend className="legend">بدا نهار</legend>
          <Seg
            options={[
              { value: "today", label: `اليوم ${fmtShort(now)}` },
              { value: "yesterday", label: `البارح ${fmtShort(addDays(now, -1))}` },
              { value: "custom", label: startMode === "custom" ? fmtShort(customDate || now) : "نهار آخر" },
            ]}
            value={startMode}
            onChange={setStartMode}
          />
          {startMode === "custom" && (
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="day" className="small muted">
                اختار النهار من الكالندرية
              </label>
              <input id="day" className="input" type="date" value={customDate} onChange={(e) => setCustomDate(e.target.value)} />
            </div>
          )}
        </fieldset>

        {fresh && freshAccount && (
          <fieldset>
            <legend className="legend">حساب جديد</legend>
            <div className="box pad col" style={{ gap: 10, background: "var(--lilac)" }}>
              <span className="b" style={{ lineHeight: 1.6, overflowWrap: "anywhere" }}>
                {freshAccount.label} · <span dir="ltr">{fresh.email}</span>
              </span>
              <span className="small b">يتسجّل مع هذي البيعة: يبدا اليوم، 30 يوم، {freshAccount.profiles === 1 ? "بلا بروفايلات" : `${freshAccount.profiles} بروفايلات`}.</span>
              <div className="grid2">
                {freshAccount.profiles > 1 && (
                  <div className="field">
                    <label htmlFor="fr-prof">البروفايل تاع الزبون</label>
                    <input id="fr-prof" className="input" type="number" inputMode="numeric" min={1} max={20} value={fresh.profile ?? ""} onChange={(e) => setFresh({ ...fresh, profile: Math.min(20, Number(e.target.value)) || null })} />
                  </div>
                )}
                <div className="field">
                  <label htmlFor="fr-cost">بشحال شريتو (دج)</label>
                  <input id="fr-cost" className="input" inputMode="numeric" value={fresh.cost} onChange={(e) => setFresh({ ...fresh, cost: e.target.value })} />
                </div>
              </div>
              <button type="button" className="btn" onClick={() => setFresh(null)}>
                لا، ماشي حساب جديد
              </button>
            </div>
          </fieldset>
        )}

        {!fresh && slots.length === 0 && !editSub && (
          <button type="button" className="btn" style={{ borderStyle: "dashed", boxShadow: "none" }} onClick={() => setAccountForm(true)}>
            <Icon name="plus" size={18} />
            زيد حساب <span dir="ltr">{product}</span> (إذا عندو إيميل)
          </button>
        )}

        {!fresh && slots.length > 0 && (
          <fieldset>
            <legend className="legend">الحساب والبروفايل</legend>
            <div className="col" style={{ gap: 8 }}>
              {slots.slice(0, 4).map((s) => {
                const k = `${s.account_id ?? ""}|${s.profile ?? ""}`;
                const on = slot && `${slot.account_id ?? ""}|${slot.profile ?? ""}` === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={!!on}
                    onClick={() => setSlotKey(k)}
                    className="btn"
                    style={{ minHeight: 56, justifyContent: "space-between", textAlign: "right", ...(on ? { background: "var(--ink)", color: "var(--yellow)" } : {}) }}
                  >
                    <span className="col">
                      <span className="bb">{s.label}</span>
                      <span className="small">{s.sub}</span>
                    </span>
                    {s.tag && (
                      <span className="chip" style={{ background: "var(--mint)", color: "var(--ink)", fontSize: 11 }}>
                        {s.tag}
                      </span>
                    )}
                  </button>
                );
              })}
              {slots.length > 4 && (
                <select
                  aria-label="بروفايل آخر"
                  className="input"
                  value={slot ? `${slot.account_id ?? ""}|${slot.profile ?? ""}` : ""}
                  onChange={(e) => setSlotKey(e.target.value)}
                >
                  {slots.map((s) => (
                    <option key={`${s.account_id}|${s.profile}`} value={`${s.account_id ?? ""}|${s.profile ?? ""}`}>
                      {s.label} · {s.sub}
                    </option>
                  ))}
                </select>
              )}
              {!editSub && (
                <button type="button" className="btn-plain" style={{ alignSelf: "flex-start", paddingInline: 0 }} onClick={() => setAccountForm(true)}>
                  <Icon name="plus" size={16} />
                  شريت حساب جديد؟ زيدو هنا
                </button>
              )}
              {sharedWith.length > 0 && (
                <span className="small b" style={{ padding: "8px 10px", background: "var(--lilac)", border: "2px solid var(--ink)", lineHeight: 1.6 }}>
                  يتقاسم بروفايل {slot?.profile} مع {sharedWith.join("، ")}. كل واحد يبقى بالرقم تاعو، والتواريخ تاعو، والتذكير تاعو.
                </span>
              )}
              {!editSub && baseGone && baseAccount && (
                <span className="small b" style={{ padding: "8px 10px", background: "var(--yellow)", border: "2px solid var(--ink)", lineHeight: 1.6 }}>
                  {baseAccount.label} اللي كان فيه كمّل عند المورّد، على هذا اقترحنا بلاصة أخرى. إذا جدّدتو، سجّلها في الصفحة تاع الحساب.
                </span>
              )}
              {accountOver && (
                <span className="small b" style={{ padding: "8px 10px", background: "var(--coral)", border: "2px solid var(--ink)", lineHeight: 1.6 }}>
                  رد بالك: {account!.label} كمّل عند المورّد. الزبون ما يخدملوش حتى تجدّد الحساب.
                </span>
              )}
              {account && devicesAfter > account.device_limit && (
                <span className="small b" style={{ padding: "8px 10px", background: "var(--coral)", border: "2px solid var(--ink)", lineHeight: 1.6 }}>
                  {account.label} يولّي فيه {devicesAfter} أجهزة، والحد {account.device_limit}.
                </span>
              )}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="legend">عدد الأجهزة في البروفايل</legend>
          <Seg
            options={[
              { value: 1, label: "جهاز واحد" },
              { value: 2, label: "جوج أجهزة ×2" },
            ]}
            value={devices}
            onChange={setDevices}
          />
          <span className="small muted" style={{ display: "block", marginTop: 8 }}>
            {devices === 2 ? "يتحسبو جوج أجهزة في عدّاد الحساب." : "بروفايل واحد = جهاز واحد."}
          </span>
        </fieldset>

        <fieldset>
          <legend className="legend">الدفع</legend>
          <Seg options={PAY_METHODS.map((m) => ({ value: m, label: m }))} value={pay} onChange={setPay} ltr />
        </fieldset>

        <div className="grid2" style={{ gap: 10, alignItems: "end" }}>
          <div className="field">
            <label htmlFor="price">السعر (دج)</label>
            <input id="price" className="input" inputMode="numeric" placeholder="مثلاً 1000" value={priceText} onChange={(e) => setPrice(e.target.value)} />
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

        {usual != null && toPrice(priceText) !== usual && (
          <button type="button" className="btn-plain" style={{ alignSelf: "flex-start", padding: 0, marginTop: -10 }} onClick={() => setPrice(String(usual))}>
            <Icon name="tag" size={16} />
            السعر المعتاد: {money(usual)}، اضغط باش تحطو
          </button>
        )}

        {!fixedClient && !known && (
          <fieldset>
            <legend className="legend">منين جا الزبون</legend>
            <div className="row wrap" style={{ gap: 8 }}>
              {SOURCES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="btn"
                  aria-pressed={s === sourceValue}
                  onClick={() => setSource(s)}
                  style={{ minHeight: 44, fontSize: 13, fontWeight: 800, ...(s === sourceValue ? { background: "var(--ink)", color: "var(--yellow)" } : {}) }}
                >
                  {s}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <div className="field">
          <label htmlFor="note">
            ملاحظة <span className="muted b">(اختياري)</span>
          </label>
          <textarea id="note" className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </form>

      <section aria-live="polite" aria-label="تاريخ النهاية" className="col" style={{ margin: "24px 16px 0", padding: 16, gap: 6, background: "var(--mint)", border: "2px solid var(--ink)", boxShadow: "5px 5px 0 var(--ink)" }}>
        <span className="b" style={{ fontSize: 13 }}>
          يكمّل في (تحسب وحدو)
        </span>
        <span style={{ fontSize: 26, lineHeight: 1.25, fontWeight: 900 }}>{fmtLong(end)}</span>
        <span className="b" style={{ fontSize: 13 }}>
          {30 * months} يوم · من {fmtLong(start)}
        </span>
        <span className="chip" style={{ alignSelf: "flex-start", background: "var(--white)", whiteSpace: "normal" }}>
          {left > 0 ? `باقي ${left} يوم` : left === 0 ? "يكمّل اليوم" : `كمّل من ${-left} يوم`} · التذكير يطلع نهار النهاية
        </span>
        {months > 1 && slot?.account_id && (
          <span className="chip" style={{ alignSelf: "flex-start", background: "var(--lilac)", whiteSpace: "normal" }}>
            يتبدّل الحساب كل 30 يوم · أول تبديل {fmtShort(addDays(start, 30))}
          </span>
        )}
        {!paid && (
          <span className="chip" style={{ alignSelf: "flex-start", background: "var(--coral)", whiteSpace: "normal" }}>
            ما خلّصش: يطلع في «الدراهم» باش تذكّرو
          </span>
        )}
      </section>

      <div className="col" style={{ padding: "20px 16px 28px", gap: 10 }}>
        {err && <p className="err">{err}</p>}
        {twin && (
          <span className="small b" style={{ padding: "8px 10px", background: "var(--coral)", border: "2px solid var(--ink)", lineHeight: 1.6 }}>
            رد بالك: {clientName(known)} عندو من قبل بيعة <span dir="ltr">{product}</span> في نفس النهار{twin.profile ? ` (بروفايل ${twin.profile})` : ""}. كمّل غير إذا شرا بروفايل آخر.
          </span>
        )}
        <button
          type="button"
          className="btn btn-y btn-big"
          disabled={busy}
          onClick={() =>
            void save().then((id) => {
              if (id) location.hash = `#/client/${id}`;
            })
          }
        >
          <Icon name="check" stroke={2.8} />
          {editSub ? "سجّل التبديل" : "سجّل البيع"}
        </button>
        {!editSub && welcomeTarget && (
          <a
            className="btn btn-m"
            style={{ minHeight: 52 }}
            href={welcomeTarget.href}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              if (welcomeTarget.copyFirst) void copyText(welcome);
              void save().then((id) => {
                if (id) location.hash = `#/client/${id}`;
              });
            }}
          >
            <Icon name="chat" size={18} />
            سجّل وابعث رسالة الترحيب (الإيميل والبروفايل)
          </a>
        )}
        <a className="btn-plain" style={{ justifyContent: "center" }} href={fixedClient ? `#/client/${fixedClient.id}` : "#/"}>
          إلغاء
        </a>
      </div>
      {accountForm && <AccountForm product={product} onClose={() => setAccountForm(false)} />}
    </div>
  );
}

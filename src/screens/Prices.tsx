import { useState } from "react";
import { useStore } from "../lib/store";
import { monthsLabel } from "../lib/dates";
import { PRODUCTS, productsOf } from "../lib/logic";
import type { Prices } from "../lib/types";
import { toPrice } from "../sheets";
import { Header, Icon, Nav, ProductChip } from "../ui";

const MONTHS = [1, 3, 6, 12];

export function PricesScreen() {
  const { data, setSetting, toast } = useStore();
  const [draft, setDraft] = useState<Prices>(() => structuredClone(data.settings.prices));
  const [busy, setBusy] = useState(false);
  const { used } = productsOf(data);
  const list = [...new Set([...used, ...PRODUCTS, ...Object.keys(draft)])];
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings.prices);

  function set(p: string, m: number, text: string) {
    const n = toPrice(text);
    setDraft((d) => {
      const row = { ...(d[p] ?? {}) };
      if (n == null) delete row[String(m)];
      else row[String(m)] = n;
      return { ...d, [p]: row };
    });
  }

  return (
    <div className="app">
      <Header back={{ href: "#/settings", label: "الإعدادات" }}>
        <h1>الأسعار تاعك</h1>
        <p className="b" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
          البرنامج يحط السعر وحدو كي تسجّل بيعة. هذي أسعار السيت نهار 22/12. إذا تبدّل السعر في السيت، بدّلو هنا تاني.
        </p>
      </Header>
      <section className="sec" style={{ paddingBottom: 24 }}>
        {list.map((p) => (
          <div key={p} className="box pad col" style={{ gap: 8 }}>
            <span>
              <ProductChip product={p} />
            </span>
            <div className="grid4">
              {MONTHS.map((m) => (
                <label key={m} className="col" style={{ gap: 4 }}>
                  <span className="small muted">{monthsLabel(m)}</span>
                  <input
                    className="input"
                    inputMode="numeric"
                    aria-label={`${p} ${monthsLabel(m)}`}
                    style={{ minHeight: 44, padding: "0 6px", textAlign: "center" }}
                    placeholder="—"
                    value={draft[p]?.[String(m)] ?? ""}
                    onChange={(e) => set(p, m, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
        <button
          className="btn btn-y btn-big"
          disabled={!dirty || busy}
          style={{ position: "sticky", bottom: 80 }}
          onClick={() => {
            setBusy(true);
            void setSetting("prices", draft)
              .then(() => toast("تسجّلو الأسعار"), () => undefined)
              .finally(() => setBusy(false));
          }}
        >
          <Icon name="check" />
          {dirty ? "سجّل الأسعار" : "كلش مسجّل"}
        </button>
      </section>
      <Nav active="settings" />
    </div>
  );
}

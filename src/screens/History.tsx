import { useCallback, useEffect, useState } from "react";
import { useStore } from "../lib/store";
import { loadChanges } from "../lib/backend";
import { describe, groupChanges, planUndo, type ChangeGroup } from "../lib/history";
import { fmtLong, toISO } from "../lib/dates";
import type { Change } from "../lib/types";
import { Header, Icon, Nav } from "../ui";

const PAGE = 100;
const BG = { add: "var(--mint)", edit: "var(--yellow)", delete: "var(--coral)" };

export function HistoryScreen() {
  const { data, add, update, toast } = useStore();
  const [list, setList] = useState<Change[] | null>(null);
  const [more, setMore] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async (before?: number) => {
    setError(false);
    try {
      const rows = await loadChanges(PAGE, before);
      setMore(rows.length === PAGE);
      setList((old) => (before && old ? [...old, ...rows] : rows));
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function undo(g: ChangeGroup) {
    const plan = planUndo(g, data);
    if (plan.insert.length + plan.update.length === 0) return toast("ما كاين والو يرجع: تبدّل من بعد ولا رجع من قبل");
    if (!confirm("نرجعو كيما كان قبل هذا التغيير؟")) return;
    try {
      for (const { table, row } of plan.insert) await add(table, [row as never]);
      for (const { table, id, patch } of plan.update) await update(table, id, patch as never);
      toast("رجع كيما كان");
      await load();
    } catch {
      /* the store already said why */
    }
  }

  let day = "";
  return (
    <div className="app">
      <Header back={{ href: "#/settings", label: "الإعدادات" }}>
        <h1>سجل التغييرات</h1>
        <p className="b" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
          كل حاجة تزادت، تبدّلت ولا تمسحت. إذا غلطت، اضغط «رجّع».
        </p>
      </Header>
      <section className="sec" style={{ paddingBottom: 24 }}>
        {error && (
          <div className="empty">
            ما قدرتش نجيب السجل.
            <button className="btn" onClick={() => void load()}>
              عاود
            </button>
          </div>
        )}
        {!list && !error && <span className="spinner" style={{ alignSelf: "center" }} aria-hidden="true" />}
        {list?.length === 0 && <div className="empty">مازال ما تبدّل والو من نهار ركّبنا السجل.</div>}
        {list &&
          groupChanges(list).map((g) => {
            const when = new Date(g.at);
            const d = toISO(when);
            const title = d !== day ? fmtLong((day = d)) : null;
            const texts = g.changes.map((c) => ({ c, t: describe(c, data) }));
            const can = g.changes.some((c) => c.op !== "INSERT" && c.tbl !== "settings");
            return (
              <div key={g.changes[0].id} className="col" style={{ gap: 8 }}>
                {title && <h2 style={{ fontSize: 17, marginTop: 6 }}>{title}</h2>}
                <article className="box pad row" style={{ alignItems: "flex-start" }}>
                  <span className="dot" style={{ marginTop: 5, background: BG[texts[0].t.kind] }} />
                  <div className="col grow" style={{ gap: 4 }}>
                    <span className="small muted" dir="ltr" style={{ alignSelf: "flex-start" }}>
                      {when.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {texts.slice(0, 6).map(({ c, t }) => (
                      <div key={c.id} className="col">
                        <span className="b" style={{ fontSize: 14 }}>
                          {t.title}
                        </span>
                        {t.lines.map((l) => (
                          <span key={l} className="small muted" style={{ lineHeight: 1.6, overflowWrap: "anywhere" }}>
                            {l}
                          </span>
                        ))}
                      </div>
                    ))}
                    {texts.length > 6 && <span className="small muted">و {texts.length - 6} آخرين</span>}
                  </div>
                  {can && (
                    <button className="btn" onClick={() => void undo(g)}>
                      <Icon name="undo" size={16} />
                      رجّع
                    </button>
                  )}
                </article>
              </div>
            );
          })}
        {list && list.length > 0 && more && (
          <button className="btn" onClick={() => void load(list[list.length - 1].id)}>
            شوف القديم
          </button>
        )}
      </section>
      <Nav active="settings" />
    </div>
  );
}

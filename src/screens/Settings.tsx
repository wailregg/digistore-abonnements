import { useEffect, useState } from "react";
import { useStore } from "../lib/store";
import { DEMO, listSnapshots, loadSnapshot, sb } from "../lib/backend";
import { TEMPLATE_INFO } from "../lib/logic";
import type { TemplateKey } from "../lib/types";
import { downloadBackup, downloadFullBackup, lastBackup, planRestore } from "../lib/backup";
import { clearPin, lockMinutes, setLockMinutes } from "../lib/pin";
import { fmtFull } from "../lib/dates";
import { Icon, Logo, Nav, Seg } from "../ui";

export function SettingsScreen() {
  const { data, add, setSetting, toast } = useStore();
  const [open, setOpen] = useState<TemplateKey | null>("welcome");
  const [draft, setDraft] = useState(data.settings.templates);
  const [lock, setLock] = useState(lockMinutes());
  const [limit, setLimit] = useState(data.settings.default_device_limit);
  const [backupAt, setBackupAt] = useState(lastBackup());
  const [newPass, setNewPass] = useState("");
  const [days, setDays] = useState<string[]>([]);
  const [day, setDay] = useState("");
  useEffect(() => {
    listSnapshots()
      .then(setDays)
      .catch(() => undefined);
  }, []);

  /** Puts back only what is missing: nothing already in the app is changed or deleted. */
  async function restoreFile(file: File | undefined) {
    if (!file) return;
    let content: unknown = null;
    try {
      content = JSON.parse(await file.text());
    } catch {
      /* not a backup file */
    }
    await restore(content);
  }

  async function restoreDay() {
    try {
      const saved = await loadSnapshot(day);
      await restore({ app: "digistore-abonnements", data: saved });
    } catch {
      toast("ما قدرتش نجيب هذي النسخة");
    }
  }

  async function restore(content: unknown) {
    const plan = planRestore(content, data);
    if (!plan) return toast("هذا الملف ماشي نسخة كاملة تاع البرنامج");
    const { clients, accounts, subs, expenses } = plan;
    if (clients.length + accounts.length + subs.length + expenses.length === 0) return toast("ما ناقص والو، كلش موجود");
    if (!confirm(`نرجعو الناقص: ${clients.length} زبون، ${accounts.length} حساب، ${subs.length} اشتراك، ${expenses.length} مصروف. حتى اللي مسحتهم بيديك يرجعو. الموجود دروك ما يتبدّلش. نكمّلو؟`)) return;
    try {
      await add("clients", clients);
      await add("accounts", accounts);
      await add("subscriptions", subs);
      await add("expenses", expenses);
      toast("رجع كلش");
    } catch {
      /* the store already showed the reason */
    }
  }

  async function changePassword() {
    if (!sb) return;
    const { error } = await sb.auth.updateUser({ password: newPass });
    if (error) return toast("ما تبدّلتش: " + error.message);
    setNewPass("");
    toast("تبدّلت كلمة السر");
  }

  async function saveTemplate(k: TemplateKey) {
    await setSetting("templates", { ...data.settings.templates, [k]: draft[k] });
    toast("تسجّلت الرسالة");
  }

  return (
    <div className="app">
      <header className="hdr">
        <h1>الإعدادات</h1>
      </header>

      <section className="sec" aria-label="الرسائل الجاهزة">
        <h2>الرسائل الجاهزة</h2>
        <span className="small muted">الكلمات بين {"{ }"} تتعمّر وحدها بمعلومات الزبون:</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {["{الاسم}", "{الاشتراك}", "{النهاية}", "{الإيميل}", "{كلمة السر}", "{البروفايل}", "{الكود}"].map((t) => (
            <span key={t} className="chip" style={{ background: "var(--lilac)" }}>
              {t}
            </span>
          ))}
        </div>
        <span className="small muted" style={{ lineHeight: 1.7 }}>
          {"{الكود}"} هو كود البروفايل كيما تديرو ديما: 1111 لبروفايل 1، 4444 لبروفايل 4. السطر اللي ما عندو باش يتعمّر ما يبانش في الرسالة.
        </span>
        <div className="box divide">
          {TEMPLATE_INFO.map(({ key, title, hint }) => {
            const isOpen = open === key;
            return (
              <div key={key} style={{ background: isOpen ? "#fdf6d8" : "var(--white)" }}>
                <button
                  type="button"
                  className="row between full"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : key)}
                  style={{ minHeight: 52, padding: "0 12px", background: "transparent", border: 0, cursor: "pointer", textAlign: "right" }}
                >
                  <span className="b" style={{ fontSize: 15 }}>
                    {title}
                  </span>
                  <span className="small muted">{hint}</span>
                </button>
                {isOpen && (
                  <div className="col" style={{ padding: "0 12px 12px", gap: 8 }}>
                    <label className="small" htmlFor={"t-" + key}>
                      نص الرسالة
                    </label>
                    <textarea
                      id={"t-" + key}
                      className="input msg"
                      rows={4}
                      value={draft[key]}
                      onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                    />
                    <button className="btn btn-y" style={{ alignSelf: "flex-start" }} onClick={() => void saveTemplate(key)}>
                      <Icon name="check" size={18} />
                      سجّل الرسالة
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="sec" aria-label="التذكير والحسابات">
        <h2>التذكير والحسابات</h2>
        <div className="box divide">
          <a className="row between" href="#/prices" style={{ minHeight: 60, padding: "8px 12px" }}>
            <span className="col">
              <span className="b" style={{ fontSize: 15 }}>
                الأسعار تاعك
              </span>
              <span className="small muted">السعر يتعمّر وحدو كي تسجّل بيعة</span>
            </span>
            <Icon name="chevron" />
          </a>
          <div className="col" style={{ padding: "10px 12px", gap: 8 }}>
            <span className="b" style={{ fontSize: 15 }}>
              وقتاش يطلع التذكير
            </span>
            <Seg
              options={[
                { value: 0, label: "نهار النهاية" },
                { value: 1, label: "نهار قبل" },
                { value: 2, label: "يومين قبل" },
              ]}
              value={data.settings.remind_before}
              onChange={(n) => void setSetting("remind_before", n).then(() => toast("تسجّل"), () => undefined)}
            />
          </div>
          <Line title="المدة" sub="شهر = 30 يوم بالضبط" right={<span className="chip">30 يوم</span>} />
          <div className="col" style={{ padding: "10px 12px", gap: 8 }}>
            <span className="b" style={{ fontSize: 15 }}>
              حد الأجهزة للحسابات الجداد
            </span>
            <div className="row">
              <input
                aria-label="حد الأجهزة"
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                style={{ width: 90 }}
              />
              <button className="btn" onClick={() => void setSetting("default_device_limit", Math.max(1, Math.min(50, limit))).then(() => toast("تسجّل"))}>
                سجّل
              </button>
            </div>
            <span className="small muted">كل حساب تقدر تبدّلو وحدو من الصفحة تاعو.</span>
          </div>
        </div>
      </section>

      <section className="sec" aria-label="الحماية">
        <h2>الحماية</h2>
        <div className="box divide">
          <div className="col" style={{ padding: "10px 12px", gap: 8 }}>
            <span className="b" style={{ fontSize: 15 }}>
              يتقفل وحدو بعد
            </span>
            <Seg
              options={[1, 5, 15, 60].map((m) => ({ value: m, label: m === 60 ? "ساعة" : m === 1 ? "دقيقة" : m > 10 ? `${m} دقيقة` : `${m} دقايق` }))}
              value={lock}
              onChange={(m) => {
                setLock(m);
                setLockMinutes(m);
                toast("تسجّل");
              }}
            />
          </div>
          <Line
            title="بدّل الكود السري"
            sub="تختار كود جديد في هذا التيليفون"
            right={
              <button
                className="btn"
                onClick={() => {
                  if (!confirm("نبدّلو الكود؟ تختار واحد جديد دروك.")) return;
                  clearPin();
                  location.reload();
                }}
              >
                بدّل
              </button>
            }
          />
          {!DEMO && (
            <div className="col" style={{ padding: "10px 12px", gap: 8 }}>
              <label className="b" htmlFor="new-pass" style={{ fontSize: 15 }}>
                بدّل كلمة السر تاع الدخول
              </label>
              <span className="small muted">إذا نسيتها، بدّلها من هنا وانت داخل: ما تحتاجش القديمة.</span>
              <div className="row">
                <input id="new-pass" className="input grow" type="password" dir="ltr" autoComplete="new-password" value={newPass} onChange={(e) => setNewPass(e.target.value)} />
                <button className="btn" disabled={newPass.length < 8} onClick={() => void changePassword()}>
                  بدّل
                </button>
              </div>
              <span className="small muted">8 حروف ولا كثر.</span>
            </div>
          )}
          <Line title="الباسووردات تاع الحسابات" sub="مخبيين، يبانو غير كي تضغط عليهم" right={<Icon name="lock" size={22} />} />
        </div>
        <div className="dark col" style={{ padding: 14, gap: 10, border: "2px solid var(--ink)", boxShadow: "4px 4px 0 var(--mint)" }}>
          <span className="bb" style={{ fontSize: 15 }}>
            نسخة احتياطية
          </span>
          <span className="small muted">
            {backupAt ? `آخر وحدة: ${fmtFull(backupAt)}` : "ما نزّلت حتى نسخة مازال"} · الكاملة فيها كلش: الزبائن، الحسابات، الاشتراكات، المصاريف والرسائل. نزّلها كل زوج سمانات.
          </span>
          <button
            className="btn btn-y"
            onClick={() => {
              downloadFullBackup(data);
              setBackupAt(lastBackup());
            }}
          >
            <Icon name="download" size={18} />
            نزّل النسخة الكاملة
          </button>
          <span className="small muted">فيها كلمات السر تاع الحسابات: خليها عندك برك، ما تبعثها لحتى واحد.</span>
          <button className="btn" onClick={() => downloadBackup(data)}>
            <Icon name="download" size={18} />
            جدول Excel (باش تقراه برك)
          </button>
          <label className="btn" style={{ cursor: "pointer" }}>
            <Icon name="refresh" size={18} />
            رجّع من نسخة كاملة
            <input
              type="file"
              accept="application/json,.json"
              style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
              onChange={(e) => {
                void restoreFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <a className="box row between" href="#/history" style={{ minHeight: 60, padding: "8px 12px" }}>
          <span className="col">
            <span className="b" style={{ fontSize: 15 }}>
              سجل التغييرات
            </span>
            <span className="small muted">واش تزاد، تبدّل ولا تمسح. إذا غلطت، ترجّعو من هنا</span>
          </span>
          <Icon name="undo" />
        </a>
        {days.length > 0 && (
          <div className="box pad col" style={{ gap: 8 }}>
            <span className="b" style={{ fontSize: 15 }}>
              النسخ اللي يديرهم البرنامج وحدو
            </span>
            <span className="small muted" style={{ lineHeight: 1.6 }}>
              نسخة كل نهار تحل فيه البرنامج، تبقى 60 يوم. ترجّع غير الحاجة الناقصة، والموجود ما يتبدّلش.
            </span>
            <div className="row">
              <select className="input grow" aria-label="نهار النسخة" value={day} onChange={(e) => setDay(e.target.value)}>
                <option value="">اختار النهار…</option>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {fmtFull(d)}
                  </option>
                ))}
              </select>
              <button className="btn" disabled={!day} onClick={() => void restoreDay()}>
                رجّع الناقص
              </button>
            </div>
          </div>
        )}
        <a className="box row between" href="#/import" style={{ minHeight: 60, padding: "8px 12px" }}>
          <span className="col">
            <span className="b" style={{ fontSize: 15 }}>
              جيب الملفات القدام
            </span>
            <span className="small muted">مرة وحدة برك، من الدوسي «les abonmont» في الـ PC</span>
          </span>
          <Icon name="chevron" />
        </a>
      </section>

      <section className="sec" aria-label="ركّبو في التيليفون" style={{ paddingBottom: 24 }}>
        <h2>ركّبو في التيليفون</h2>
        <div className="box pad row" style={{ alignItems: "flex-start", gap: 14 }}>
          <div className="col" style={{ alignItems: "center", gap: 6 }}>
            <Logo size={60} />
            <span className="small">اشتراكاتي</span>
          </div>
          <ol className="b" style={{ margin: 0, paddingInlineStart: 18, fontSize: 13, lineHeight: 1.7 }}>
            <li>
              افتح هذا الرابط في <span dir="ltr">Chrome</span>.
            </li>
            <li>
              اضغط ⋮ ومبعد <span dir="ltr">«Ajouter à l'écran d'accueil»</span> ولا «Installer l'application».
            </li>
            <li>يطلعلك كيما تطبيق، بلوغو البرق.</li>
          </ol>
        </div>
        {!DEMO && (
          <button
            className="btn"
            onClick={() => {
              if (confirm("تخرج من الحساب في هذا التيليفون؟")) {
                clearPin();
                void sb?.auth.signOut();
              }
            }}
          >
            اخرج من الحساب
          </button>
        )}
      </section>

      <Nav active="settings" />
    </div>
  );
}

function Line({ title, sub, right }: { title: string; sub: string; right: React.ReactNode }) {
  return (
    <div className="row between" style={{ minHeight: 60, padding: "8px 12px" }}>
      <span className="col">
        <span className="b" style={{ fontSize: 15 }}>
          {title}
        </span>
        <span className="small muted">{sub}</span>
      </span>
      {right}
    </div>
  );
}

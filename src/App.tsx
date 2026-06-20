import { useState, useEffect, useCallback, useRef } from "react";

// ─── CONSTANTS & HELPERS ────────────────────────────────────────────────────
const CURRENCIES = [
  { code: "OMR", symbol: "ر.ع", name: "ريال عُماني" },
  { code: "SAR", symbol: "ر.س", name: "ريال سعودي" },
  { code: "AED", symbol: "د.إ", name: "درهم إماراتي" },
  { code: "USD", symbol: "$", name: "دولار أمريكي" },
  { code: "EUR", symbol: "€", name: "يورو" },
  { code: "GBP", symbol: "£", name: "جنيه إسترليني" },
];

const MONTHS_AR = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];

const EXPENSE_CATEGORIES = ["سكن","مواصلات","طعام","صحة","تعليم","ترفيه","ملابس","اتصالات","كهرباء وماء","أخرى"];

const fmt = (amount, sym = "ر.ع") => `${Number(amount || 0).toLocaleString("ar-OM", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} ${sym}`;

const now = new Date();
const THIS_MONTH = now.getMonth();
const THIS_YEAR = now.getFullYear();

// ─── INITIAL STATE ───────────────────────────────────────────────────────────
const INIT = {
  currency: { code: "OMR", symbol: "ر.ع", name: "ريال عُماني" },
  darkMode: true,
  fontSize: "md",
  pin: "",
  pinEnabled: false,
  incomes: [],
  expenses: [],
  loans: [],
  goals: [],
  debts: [],
  projects: [],
  completedInstallments: [],
  investments: [],
  charities: [],
  lastSaved: null,
  activeMonth: THIS_MONTH,
  activeYear: THIS_YEAR,
};

// ─── SUPABASE MOCK (replace with real keys) ──────────────────────────────────
const saveToCloud = async (data) => {
  try {
    localStorage.setItem("ams_cloud_backup", JSON.stringify({ ...data, lastSaved: new Date().toISOString() }));
    return true;
  } catch { return false; }
};
const loadFromCloud = async () => {
  try {
    const d = localStorage.getItem("ams_cloud_backup");
    return d ? JSON.parse(d) : null;
  } catch { return null; }
};

// ─── MAIN APP ────────────────────────────────────────────────────────────────
export default function AMSApp() {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem("ams_data");
      return saved ? { ...INIT, ...JSON.parse(saved) } : INIT;
    } catch { return INIT; }
  });
  const [page, setPage] = useState("dashboard");
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [pinLocked, setPinLocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const autoSaveTimer = useRef(null);

  const update = useCallback((patch) => {
    setState(prev => {
      const next = typeof patch === "function" ? patch(prev) : { ...prev, ...patch };
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = setTimeout(() => {
        localStorage.setItem("ams_data", JSON.stringify(next));
        saveToCloud(next);
      }, 500);
      return next;
    });
  }, []);

  useEffect(() => {
    if (state.pinEnabled && state.pin) setPinLocked(true);
  }, []);

  const sym = state.currency.symbol;

  // ─── COMPUTED FINANCIALS ─────────────────────────────────────────────────
  const monthIncomes = state.incomes.filter(i =>
    !i.month || (Number(i.month) - 1 === state.activeMonth && Number(i.year || THIS_YEAR) === state.activeYear)
  );
  const totalIncome = state.incomes.filter(i => i.type === "fixed").reduce((s, i) => s + Number(i.amount || 0), 0)
    + state.incomes.filter(i => i.type === "extra" && !i.month).reduce((s, i) => s + Number(i.amount || 0), 0);

  const totalFixedIncome = state.incomes.filter(i => i.type === "fixed").reduce((s, i) => s + Number(i.amount || 0), 0);

  const monthExpenses = state.expenses.filter(e => {
    if (!e.date) return true;
    const d = new Date(e.date);
    return d.getMonth() === state.activeMonth && d.getFullYear() === state.activeYear;
  });
  const totalExpenses = monthExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalLoanPayments = state.loans.reduce((s, l) => s + Number(l.monthly || 0), 0);
  const netBalance = totalIncome - totalExpenses - totalLoanPayments;
  const totalDebt = state.loans.reduce((s, l) => s + Number(l.remaining || 0), 0);
  const savingsRate = totalIncome > 0 ? ((netBalance / totalIncome) * 100).toFixed(1) : 0;

  // ─── SMART ALERTS ────────────────────────────────────────────────────────
  const alerts = [];
  if (netBalance < 0) alerts.push({ type: "danger", msg: `⚠️ رصيدك الصافي سالب: ${fmt(Math.abs(netBalance), sym)}` });
  if (savingsRate < 10 && savingsRate >= 0) alerts.push({ type: "warning", msg: `💡 نسبة الادخار منخفضة: ${savingsRate}%` });
  if (totalLoanPayments > totalIncome * 0.4) alerts.push({ type: "warning", msg: `🏦 أقساط القروض تتجاوز 40% من دخلك` });
  state.loans.forEach(l => {
    if (Number(l.remaining) < Number(l.monthly) * 2) alerts.push({ type: "success", msg: `🎉 قرض "${l.name}" على وشك الانتهاء!` });
  });
  state.goals.forEach(g => {
    const pct = Number(g.saved) / Number(g.target) * 100;
    if (pct >= 100) alerts.push({ type: "success", msg: `🏆 هدف "${g.name}" اكتمل!` });
  });

  const pages = [
    { id: "dashboard", icon: "◈", label: "لوحة القيادة" },
    { id: "income", icon: "💰", label: "الإيرادات" },
    { id: "expenses", icon: "💸", label: "المصاريف" },
    { id: "loans", icon: "🏦", label: "القروض" },
    { id: "goals", icon: "🎯", label: "الأهداف" },
    { id: "debts", icon: "💳", label: "الديون" },
    { id: "projects", icon: "🏗️", label: "المشاريع" },
    { id: "cashflow", icon: "📈", label: "التدفق النقدي" },
    { id: "analytics", icon: "📊", label: "التحليلات" },
    { id: "forecast", icon: "🔮", label: "التنبؤات" },
    { id: "advisor", icon: "🤖", label: "المستشار" },
    { id: "charity", icon: "🤲", label: "الأعمال الخيرية" },
    { id: "investments", icon: "📈", label: "الاستثمارات" },
    { id: "personality", icon: "🧠", label: "شخصيتك المالية" },
    { id: "completed", icon: "✅", label: "الأقساط المنتهية" },
    { id: "sync", icon: "☁️", label: "المزامنة" },
    { id: "settings", icon: "⚙️", label: "الإعدادات" },
  ];

  const fontSizes = { sm: "13px", md: "15px", lg: "17px" };

  if (pinLocked) {
    return (
      <div style={{ ...styles.pinScreen, background: state.darkMode ? "#0a0e1a" : "#f0f4ff" }}>
        <div style={styles.pinBox}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔐</div>
          <div style={{ color: state.darkMode ? "#c9d6ff" : "#1a2040", fontSize: 22, fontWeight: 700, marginBottom: 24 }}>AMS — أدخل الرمز السري</div>
          <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
            {[0,1,2,3].map(i => (
              <div key={i} style={{ width: 16, height: 16, borderRadius: "50%", background: pinInput.length > i ? "#6c8eff" : (state.darkMode ? "#2a3050" : "#c0ccff"), transition: "background 0.2s" }} />
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, maxWidth: 200 }}>
            {[1,2,3,4,5,6,7,8,9,"",0,"⌫"].map((k, idx) => (
              <button key={idx} onClick={() => {
                if (k === "⌫") { setPinInput(p => p.slice(0,-1)); return; }
                if (k === "") return;
                const np = pinInput + k;
                setPinInput(np);
                if (np.length === 4) {
                  if (np === state.pin) { setPinLocked(false); setPinInput(""); }
                  else { setPinInput(""); }
                }
              }} style={{ ...styles.pinBtn, background: state.darkMode ? "#1a2040" : "#dde4ff", color: state.darkMode ? "#c9d6ff" : "#1a2040" }}>
                {k}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" style={{ ...styles.root, background: state.darkMode ? "#070b18" : "#f5f7ff", color: state.darkMode ? "#d8e0ff" : "#1a2040", fontSize: fontSizes[state.fontSize] || "15px" }}>
      {/* SIDEBAR */}
      <aside style={{ ...styles.sidebar, background: state.darkMode ? "#0d1225" : "#ffffff", borderLeft: state.darkMode ? "1px solid #1e2845" : "1px solid #dde4ff" }}>
        <div style={styles.logo}>
          <span style={styles.logoText}>AMS</span>
          <span style={styles.logoSub}>المالي الذكي</span>
        </div>
        <nav style={styles.nav}>
          {pages.map(p => (
            <button key={p.id} onClick={() => setPage(p.id)} style={{
              ...styles.navBtn,
              background: page === p.id ? (state.darkMode ? "#1a2845" : "#e8ecff") : "transparent",
              color: page === p.id ? "#6c8eff" : (state.darkMode ? "#8898cc" : "#556080"),
              borderRight: page === p.id ? "3px solid #6c8eff" : "3px solid transparent",
            }}>
              <span style={{ marginLeft: 8 }}>{p.icon}</span>
              <span>{p.label}</span>
            </button>
          ))}
        </nav>
        <div style={{ padding: "12px 16px", borderTop: state.darkMode ? "1px solid #1e2845" : "1px solid #dde4ff" }}>
          <div style={{ fontSize: 11, color: state.darkMode ? "#445588" : "#99aabb" }}>آخر حفظ</div>
          <div style={{ fontSize: 12, color: state.darkMode ? "#6677aa" : "#778899" }}>{state.lastSaved ? new Date(state.lastSaved).toLocaleString("ar") : "لم يُحفظ بعد"}</div>
        </div>
      </aside>

      {/* MAIN */}
      <main style={styles.main}>
        {/* TOPBAR */}
        <div style={{ ...styles.topbar, background: state.darkMode ? "#0d1225" : "#ffffff", borderBottom: state.darkMode ? "1px solid #1e2845" : "1px solid #dde4ff" }}>
          <div style={{ fontWeight: 700, fontSize: 18, color: state.darkMode ? "#c9d6ff" : "#1a2040" }}>
            {pages.find(p => p.id === page)?.label}
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {/* Month selector */}
            <select value={state.activeMonth} onChange={e => update({ activeMonth: Number(e.target.value) })} style={styles.select(state.darkMode)}>
              {MONTHS_AR.map((m, i) => <option key={i} value={i}>{m}</option>)}
            </select>
            <select value={state.activeYear} onChange={e => update({ activeYear: Number(e.target.value) })} style={styles.select(state.darkMode)}>
              {[2023,2024,2025,2026,2027].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <button onClick={() => update({ darkMode: !state.darkMode })} style={styles.iconBtn(state.darkMode)}>
              {state.darkMode ? "☀️" : "🌙"}
            </button>
            <div style={{ fontSize: 13, color: state.darkMode ? "#6677aa" : "#8899bb", fontWeight: 600 }}>{sym}</div>
          </div>
        </div>

        {/* ALERTS */}
        {alerts.length > 0 && (
          <div style={{ padding: "8px 20px", display: "flex", gap: 8, flexWrap: "wrap" }}>
            {alerts.map((a, i) => (
              <div key={i} style={{ ...styles.alert, background: a.type === "danger" ? "#ff4d6d22" : a.type === "success" ? "#00d97e22" : "#ffb74d22", border: `1px solid ${a.type === "danger" ? "#ff4d6d66" : a.type === "success" ? "#00d97e66" : "#ffb74d66"}`, color: a.type === "danger" ? "#ff6b85" : a.type === "success" ? "#00d97e" : "#ffb74d" }}>
                {a.msg}
              </div>
            ))}
          </div>
        )}

        {/* PAGES */}
        <div style={styles.pageContent}>
          {page === "dashboard" && <Dashboard state={state} update={update} sym={sym} fmt={fmt} netBalance={netBalance} totalIncome={totalIncome} totalExpenses={totalExpenses} totalLoanPayments={totalLoanPayments} savingsRate={savingsRate} totalDebt={totalDebt} />}
          {page === "income" && <IncomePage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "expenses" && <ExpensesPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "loans" && <LoansPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "goals" && <GoalsPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "debts" && <DebtsPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "projects" && <ProjectsPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "cashflow" && <CashflowPage state={state} sym={sym} fmt={fmt} netBalance={netBalance} totalIncome={totalIncome} totalExpenses={totalExpenses} totalLoanPayments={totalLoanPayments} />}
          {page === "analytics" && <AnalyticsPage state={state} sym={sym} fmt={fmt} totalIncome={totalIncome} totalExpenses={totalExpenses} netBalance={netBalance} savingsRate={savingsRate} totalDebt={totalDebt} />}
          {page === "forecast" && <ForecastPage state={state} sym={sym} fmt={fmt} totalFixedIncome={totalFixedIncome} totalExpenses={totalExpenses} totalLoanPayments={totalLoanPayments} />}
          {page === "advisor" && <AdvisorPage state={state} sym={sym} netBalance={netBalance} totalIncome={totalIncome} totalExpenses={totalExpenses} savingsRate={savingsRate} totalDebt={totalDebt} />}
          {page === "charity" && <CharityPage state={state} update={update} sym={sym} fmt={fmt} totalIncome={totalIncome} />}
          {page === "investments" && <InvestmentsPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "personality" && <PersonalityPage state={state} sym={sym} savingsRate={savingsRate} totalDebt={totalDebt} totalIncome={totalIncome} netBalance={netBalance} />}
          {page === "completed" && <CompletedPage state={state} update={update} sym={sym} fmt={fmt} />}
          {page === "sync" && <SyncPage state={state} update={update} syncing={syncing} setSyncing={setSyncing} syncMsg={syncMsg} setSyncMsg={setSyncMsg} />}
          {page === "settings" && <SettingsPage state={state} update={update} pinInput={pinInput} setPinInput={setPinInput} showPinModal={showPinModal} setShowPinModal={setShowPinModal} />}
        </div>
      </main>
    </div>
  );
}

// ─── DASHBOARD ───────────────────────────────────────────────────────────────
function Dashboard({ state, update, sym, fmt, netBalance, totalIncome, totalExpenses, totalLoanPayments, savingsRate, totalDebt }) {
  const dark = state.darkMode;
  const kpis = [
    { label: "إجمالي الإيرادات", value: fmt(totalIncome, sym), color: "#00d97e", icon: "📥" },
    { label: "إجمالي المصاريف", value: fmt(totalExpenses, sym), color: "#ff4d6d", icon: "📤" },
    { label: "صافي الرصيد", value: fmt(netBalance, sym), color: netBalance >= 0 ? "#6c8eff" : "#ff4d6d", icon: "💎" },
    { label: "أقساط القروض", value: fmt(totalLoanPayments, sym), color: "#ffb74d", icon: "🏦" },
    { label: "نسبة الادخار", value: `${savingsRate}%`, color: "#a855f7", icon: "🎯" },
    { label: "إجمالي الديون", value: fmt(totalDebt, sym), color: "#f43f5e", icon: "📋" },
  ];

  // Expense by category for mini chart
  const catTotals = {};
  EXPENSE_CATEGORIES.forEach(c => { catTotals[c] = 0; });
  state.expenses.forEach(e => { catTotals[e.category || "أخرى"] = (catTotals[e.category || "أخرى"] || 0) + Number(e.amount || 0); });
  const topCats = Object.entries(catTotals).filter(([,v]) => v > 0).sort((a,b) => b[1]-a[1]).slice(0, 5);
  const maxCat = Math.max(...topCats.map(c => c[1]), 1);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 24 }}>
        {kpis.map((k, i) => (
          <div key={i} style={{ ...styles.card(dark), borderTop: `3px solid ${k.color}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span style={{ fontSize: 22 }}>{k.icon}</span>
              <span style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb", fontWeight: 600 }}>{k.label}</span>
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        {/* Expense distribution */}
        <div style={styles.card(dark)}>
          <div style={styles.cardTitle(dark)}>توزيع المصاريف</div>
          {topCats.length === 0 ? <div style={{ color: dark ? "#445577" : "#aab0cc", textAlign: "center", padding: 20 }}>لا توجد مصاريف بعد</div> : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {topCats.map(([cat, val], i) => {
                const colors = ["#6c8eff","#00d97e","#ffb74d","#f43f5e","#a855f7"];
                return (
                  <div key={cat}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13 }}>
                      <span>{cat}</span><span style={{ color: colors[i] }}>{fmt(val, sym)}</span>
                    </div>
                    <div style={{ height: 6, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 3 }}>
                      <div style={{ height: "100%", width: `${(val/maxCat)*100}%`, background: colors[i], borderRadius: 3, transition: "width 0.6s ease" }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Income sources */}
        <div style={styles.card(dark)}>
          <div style={styles.cardTitle(dark)}>مصادر الإيرادات</div>
          {state.incomes.length === 0 ? <div style={{ color: dark ? "#445577" : "#aab0cc", textAlign: "center", padding: 20 }}>لا توجد إيرادات بعد</div> : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {state.incomes.map((inc, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", background: dark ? "#121830" : "#f0f4ff", borderRadius: 8 }}>
                  <span style={{ fontSize: 13 }}>{inc.name}</span>
                  <span style={{ color: "#00d97e", fontWeight: 700, fontSize: 13 }}>{fmt(inc.amount, sym)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active loans */}
        <div style={styles.card(dark)}>
          <div style={styles.cardTitle(dark)}>القروض النشطة</div>
          {state.loans.length === 0 ? <div style={{ color: dark ? "#445577" : "#aab0cc", textAlign: "center", padding: 20 }}>لا توجد قروض</div> : (
            state.loans.map((l, i) => {
              const pct = Math.min(100, (1 - Number(l.remaining)/Number(l.amount)) * 100);
              return (
                <div key={i} style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13 }}>
                    <span>{l.name}</span><span style={{ color: "#ffb74d" }}>{fmt(l.remaining, sym)}</span>
                  </div>
                  <div style={{ height: 6, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 3 }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: "#ffb74d", borderRadius: 3 }} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Goals progress */}
        <div style={styles.card(dark)}>
          <div style={styles.cardTitle(dark)}>الأهداف المالية</div>
          {state.goals.length === 0 ? <div style={{ color: dark ? "#445577" : "#aab0cc", textAlign: "center", padding: 20 }}>لا توجد أهداف بعد</div> : (
            state.goals.map((g, i) => {
              const pct = Math.min(100, (Number(g.saved)/Number(g.target))*100);
              return (
                <div key={i} style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13 }}>
                    <span>{g.name}</span><span style={{ color: "#a855f7" }}>{pct.toFixed(0)}%</span>
                  </div>
                  <div style={{ height: 6, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 3 }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: "#a855f7", borderRadius: 3 }} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// ─── INCOME PAGE ─────────────────────────────────────────────────────────────
function IncomePage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", amount: "", type: "fixed", bonus: "", bonusMonth: "1" });
  const [editIdx, setEditIdx] = useState(-1);

  const save = () => {
    if (!form.name || !form.amount) return;
    const incomes = [...state.incomes];
    if (editIdx >= 0) incomes[editIdx] = form;
    else incomes.push({ ...form, id: Date.now() });
    update({ incomes });
    setForm({ name: "", amount: "", type: "fixed", bonus: "", bonusMonth: "1" });
    setEditIdx(-1);
  };

  const del = (i) => update({ incomes: state.incomes.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.incomes[i]); setEditIdx(i); };

  const total = state.incomes.reduce((s, i) => s + Number(i.amount || 0), 0);

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة مصدر دخل</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم المصدر" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} style={styles.input(dark)} />
          <select value={form.type} onChange={e => setForm(p => ({...p, type: e.target.value}))} style={styles.input(dark)}>
            <option value="fixed">ثابت</option>
            <option value="extra">إضافي</option>
          </select>
          <input type="number" placeholder="علاوة سنوية %" value={form.bonus} onChange={e => setForm(p => ({...p, bonus: e.target.value}))} style={styles.input(dark)} />
          <select value={form.bonusMonth} onChange={e => setForm(p => ({...p, bonusMonth: e.target.value}))} style={styles.input(dark)}>
            {MONTHS_AR.map((m, i) => <option key={i} value={i+1}>{m}</option>)}
          </select>
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>

      <div style={styles.card(dark)}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={styles.cardTitle(dark)}>مصادر الدخل</div>
          <div style={{ color: "#00d97e", fontWeight: 800 }}>الإجمالي: {fmt(total, sym)}</div>
        </div>
        {state.incomes.length === 0 ? <EmptyState dark={dark} msg="لا توجد إيرادات بعد" /> : (
          <table style={styles.table}>
            <thead><tr style={{ color: dark ? "#556688" : "#8899bb", fontSize: 12 }}>
              <th style={styles.th}>الاسم</th><th style={styles.th}>المبلغ</th><th style={styles.th}>النوع</th><th style={styles.th}>العلاوة</th><th style={styles.th}>إجراء</th>
            </tr></thead>
            <tbody>
              {state.incomes.map((inc, i) => (
                <tr key={i} style={{ borderBottom: dark ? "1px solid #1e2845" : "1px solid #eef0ff" }}>
                  <td style={styles.td}>{inc.name}</td>
                  <td style={{ ...styles.td, color: "#00d97e", fontWeight: 700 }}>{fmt(inc.amount, sym)}</td>
                  <td style={styles.td}><span style={{ ...styles.badge, background: inc.type === "fixed" ? "#6c8eff22" : "#ffb74d22", color: inc.type === "fixed" ? "#6c8eff" : "#ffb74d" }}>{inc.type === "fixed" ? "ثابت" : "إضافي"}</span></td>
                  <td style={styles.td}>{inc.bonus ? `${inc.bonus}% - ${MONTHS_AR[inc.bonusMonth-1]}` : "-"}</td>
                  <td style={styles.td}>
                    <button onClick={() => edit(i)} style={styles.editBtn}>✏️</button>
                    <button onClick={() => del(i)} style={styles.delBtn}>🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── EXPENSES PAGE ────────────────────────────────────────────────────────────
function ExpensesPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", amount: "", type: "fixed", category: "أخرى", date: "" });
  const [editIdx, setEditIdx] = useState(-1);
  const [filterCat, setFilterCat] = useState("الكل");
  const [filterType, setFilterType] = useState("الكل");

  const save = () => {
    if (!form.name || !form.amount) return;
    const expenses = [...state.expenses];
    if (editIdx >= 0) expenses[editIdx] = form;
    else expenses.push({ ...form, id: Date.now() });
    update({ expenses });
    setForm({ name: "", amount: "", type: "fixed", category: "أخرى", date: "" });
    setEditIdx(-1);
  };

  const del = (i) => update({ expenses: state.expenses.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.expenses[i]); setEditIdx(i); };

  let filtered = state.expenses;
  if (filterCat !== "الكل") filtered = filtered.filter(e => e.category === filterCat);
  if (filterType !== "الكل") filtered = filtered.filter(e => e.type === filterType);
  filtered = filtered.filter(e => {
    if (!e.date) return true;
    const d = new Date(e.date);
    return d.getMonth() === state.activeMonth && d.getFullYear() === state.activeYear;
  });

  const total = filtered.reduce((s, e) => s + Number(e.amount || 0), 0);
  const loanTotal = state.loans.reduce((s, l) => s + Number(l.monthly || 0), 0);

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة مصروف</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم المصروف" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} style={styles.input(dark)} />
          <select value={form.type} onChange={e => setForm(p => ({...p, type: e.target.value}))} style={styles.input(dark)}>
            <option value="fixed">ثابت</option><option value="variable">متغير</option>
          </select>
          <select value={form.category} onChange={e => setForm(p => ({...p, category: e.target.value}))} style={styles.input(dark)}>
            {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="date" value={form.date} onChange={e => setForm(p => ({...p, date: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>

      <div style={styles.card(dark)}>
        <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
          <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={styles.select(dark)}>
            <option value="الكل">كل الفئات</option>
            {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={filterType} onChange={e => setFilterType(e.target.value)} style={styles.select(dark)}>
            <option value="الكل">كل الأنواع</option><option value="fixed">ثابت</option><option value="variable">متغير</option>
          </select>
          <div style={{ marginRight: "auto", color: "#ff4d6d", fontWeight: 800 }}>الإجمالي: {fmt(total, sym)}</div>
        </div>
        {filtered.length === 0 ? <EmptyState dark={dark} msg="لا توجد مصاريف" /> : (
          <table style={styles.table}>
            <thead><tr style={{ color: dark ? "#556688" : "#8899bb", fontSize: 12 }}>
              <th style={styles.th}>الاسم</th><th style={styles.th}>المبلغ</th><th style={styles.th}>الفئة</th><th style={styles.th}>النوع</th><th style={styles.th}>التاريخ</th><th style={styles.th}>إجراء</th>
            </tr></thead>
            <tbody>
              {filtered.map((e, i) => (
                <tr key={i} style={{ borderBottom: dark ? "1px solid #1e2845" : "1px solid #eef0ff" }}>
                  <td style={styles.td}>{e.name}</td>
                  <td style={{ ...styles.td, color: "#ff4d6d", fontWeight: 700 }}>{fmt(e.amount, sym)}</td>
                  <td style={styles.td}>{e.category}</td>
                  <td style={styles.td}><span style={{ ...styles.badge, background: e.type === "fixed" ? "#6c8eff22" : "#ffb74d22", color: e.type === "fixed" ? "#6c8eff" : "#ffb74d" }}>{e.type === "fixed" ? "ثابت" : "متغير"}</span></td>
                  <td style={styles.td}>{e.date || "-"}</td>
                  <td style={styles.td}><button onClick={() => edit(state.expenses.indexOf(e))} style={styles.editBtn}>✏️</button><button onClick={() => del(state.expenses.indexOf(e))} style={styles.delBtn}>🗑️</button></td>
                </tr>
              ))}
              {/* Loans row (display only) */}
              {loanTotal > 0 && (
                <tr style={{ borderBottom: dark ? "1px solid #1e2845" : "1px solid #eef0ff", opacity: 0.7 }}>
                  <td style={styles.td}>🏦 أقساط القروض (للعرض فقط)</td>
                  <td style={{ ...styles.td, color: "#ffb74d", fontWeight: 700 }}>{fmt(loanTotal, sym)}</td>
                  <td style={styles.td}>قروض</td><td style={styles.td}><span style={{ ...styles.badge, background: "#ffb74d22", color: "#ffb74d" }}>تلقائي</span></td>
                  <td style={styles.td} colSpan={2}>-</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── LOANS PAGE ───────────────────────────────────────────────────────────────
function LoansPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", amount: "", remaining: "", monthly: "", bank: "" });
  const [editIdx, setEditIdx] = useState(-1);
  const [payAmt, setPayAmt] = useState({});

  const save = () => {
    if (!form.name || !form.amount) return;
    const loans = [...state.loans];
    const entry = { ...form, remaining: form.remaining || form.amount };
    if (editIdx >= 0) loans[editIdx] = entry;
    else loans.push({ ...entry, id: Date.now() });
    update({ loans });
    setForm({ name: "", amount: "", remaining: "", monthly: "", bank: "" });
    setEditIdx(-1);
  };

  const del = (i) => update({ loans: state.loans.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.loans[i]); setEditIdx(i); };
  const pay = (i) => {
    const amt = Number(payAmt[i] || state.loans[i].monthly || 0);
    const loans = state.loans.map((l, idx) => idx === i ? { ...l, remaining: Math.max(0, Number(l.remaining) - amt) } : l);
    update({ loans });
    setPayAmt(p => ({...p, [i]: ""}));
  };

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة قرض</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم القرض" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ الكلي" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المتبقي" value={form.remaining} onChange={e => setForm(p => ({...p, remaining: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="القسط الشهري" value={form.monthly} onChange={e => setForm(p => ({...p, monthly: e.target.value}))} style={styles.input(dark)} />
          <input placeholder="البنك / الجهة" value={form.bank} onChange={e => setForm(p => ({...p, bank: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        {state.loans.length === 0 && <div style={styles.card(dark)}><EmptyState dark={dark} msg="لا توجد قروض" /></div>}
        {state.loans.map((l, i) => {
          const pct = Math.min(100, (1 - Number(l.remaining)/Number(l.amount)) * 100);
          const done = Number(l.remaining) <= 0;
          return (
            <div key={i} style={{ ...styles.card(dark), border: done ? "1px solid #00d97e" : undefined }}>
              {done && <div style={{ textAlign: "center", fontSize: 32, marginBottom: 8 }}>🎉</div>}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ fontWeight: 700 }}>{l.name}</div>
                <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb" }}>{l.bank}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}>
                  <div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>المبلغ الكلي</div>
                  <div style={{ color: "#ffb74d", fontWeight: 700 }}>{fmt(l.amount, sym)}</div>
                </div>
                <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}>
                  <div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>المتبقي</div>
                  <div style={{ color: done ? "#00d97e" : "#ff4d6d", fontWeight: 700 }}>{done ? "مكتمل ✅" : fmt(l.remaining, sym)}</div>
                </div>
                <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}>
                  <div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>القسط الشهري</div>
                  <div style={{ color: "#6c8eff", fontWeight: 700 }}>{fmt(l.monthly, sym)}</div>
                </div>
                <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}>
                  <div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>نسبة السداد</div>
                  <div style={{ color: "#a855f7", fontWeight: 700 }}>{pct.toFixed(0)}%</div>
                </div>
              </div>
              <div style={{ height: 8, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 4, marginBottom: 12 }}>
                <div style={{ height: "100%", width: `${pct}%`, background: done ? "#00d97e" : "#ffb74d", borderRadius: 4, transition: "width 0.6s" }} />
              </div>
              {!done && (
                <div style={{ display: "flex", gap: 8 }}>
                  <input type="number" placeholder={`دفعة (${fmt(l.monthly, sym)})`} value={payAmt[i] || ""} onChange={e => setPayAmt(p => ({...p, [i]: e.target.value}))} style={{ ...styles.input(dark), flex: 1, marginBottom: 0 }} />
                  <button onClick={() => pay(i)} style={{ ...styles.primaryBtn, marginTop: 0, padding: "8px 14px" }}>دفعة</button>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button onClick={() => edit(i)} style={styles.editBtn}>✏️ تعديل</button>
                <button onClick={() => del(i)} style={styles.delBtn}>🗑️ حذف</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── GOALS PAGE ───────────────────────────────────────────────────────────────
function GoalsPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", target: "", saved: "", monthly: "" });
  const [editIdx, setEditIdx] = useState(-1);
  const [addAmt, setAddAmt] = useState({});

  const save = () => {
    if (!form.name || !form.target) return;
    const goals = [...state.goals];
    if (editIdx >= 0) goals[editIdx] = form;
    else goals.push({ ...form, id: Date.now(), saved: form.saved || 0 });
    update({ goals });
    setForm({ name: "", target: "", saved: "", monthly: "" });
    setEditIdx(-1);
  };

  const del = (i) => update({ goals: state.goals.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.goals[i]); setEditIdx(i); };
  const addSaving = (i) => {
    const amt = Number(addAmt[i] || state.goals[i].monthly || 0);
    const goals = state.goals.map((g, idx) => idx === i ? { ...g, saved: Math.min(Number(g.target), Number(g.saved) + amt) } : g);
    update({ goals });
    setAddAmt(p => ({...p, [i]: ""}));
  };

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة هدف مالي</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم الهدف" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ المستهدف" value={form.target} onChange={e => setForm(p => ({...p, target: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المحفوظ حالياً" value={form.saved} onChange={e => setForm(p => ({...p, saved: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="الدفعة الشهرية" value={form.monthly} onChange={e => setForm(p => ({...p, monthly: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        {state.goals.length === 0 && <div style={styles.card(dark)}><EmptyState dark={dark} msg="لا توجد أهداف بعد" /></div>}
        {state.goals.map((g, i) => {
          const pct = Math.min(100, (Number(g.saved)/Number(g.target))*100);
          const remaining = Number(g.target) - Number(g.saved);
          const months = g.monthly > 0 ? Math.ceil(remaining / Number(g.monthly)) : "—";
          const done = pct >= 100;
          return (
            <div key={i} style={{ ...styles.card(dark), border: done ? "1px solid #a855f7" : undefined }}>
              {done && <div style={{ textAlign: "center", fontSize: 32, marginBottom: 8 }}>🏆</div>}
              <div style={{ fontWeight: 700, marginBottom: 8 }}>{g.name}</div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 12 }}>
                <span style={{ color: "#a855f7" }}>{fmt(g.saved, sym)} / {fmt(g.target, sym)}</span>
                <span style={{ color: dark ? "#556688" : "#8899bb" }}>متبقي {months} شهر</span>
              </div>
              <div style={{ height: 10, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 5, marginBottom: 12 }}>
                <div style={{ height: "100%", width: `${pct}%`, background: "linear-gradient(90deg, #a855f7, #6c8eff)", borderRadius: 5, transition: "width 0.6s" }} />
              </div>
              <div style={{ textAlign: "center", fontWeight: 800, color: "#a855f7", marginBottom: 12 }}>{pct.toFixed(1)}%</div>
              {!done && (
                <div style={{ display: "flex", gap: 8 }}>
                  <input type="number" placeholder="إضافة مبلغ" value={addAmt[i] || ""} onChange={e => setAddAmt(p => ({...p, [i]: e.target.value}))} style={{ ...styles.input(dark), flex: 1, marginBottom: 0 }} />
                  <button onClick={() => addSaving(i)} style={{ ...styles.primaryBtn, marginTop: 0, padding: "8px 14px" }}>إضافة</button>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button onClick={() => edit(i)} style={styles.editBtn}>✏️</button>
                <button onClick={() => del(i)} style={styles.delBtn}>🗑️</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── DEBTS PAGE ───────────────────────────────────────────────────────────────
function DebtsPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", amount: "", remaining: "", type: "owe", notes: "" });
  const [editIdx, setEditIdx] = useState(-1);
  const [payAmt, setPayAmt] = useState({});

  const save = () => {
    if (!form.name || !form.amount) return;
    const debts = [...state.debts];
    if (editIdx >= 0) debts[editIdx] = form;
    else debts.push({ ...form, remaining: form.remaining || form.amount, id: Date.now() });
    update({ debts });
    setForm({ name: "", amount: "", remaining: "", type: "owe", notes: "" });
    setEditIdx(-1);
  };

  const del = (i) => update({ debts: state.debts.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.debts[i]); setEditIdx(i); };
  const pay = (i) => {
    const amt = Number(payAmt[i] || 0);
    if (!amt) return;
    const debts = state.debts.map((d, idx) => idx === i ? { ...d, remaining: Math.max(0, Number(d.remaining) - amt) } : d);
    update({ debts });
    setPayAmt(p => ({...p, [i]: ""}));
  };

  const iOwe = state.debts.filter(d => d.type === "owe");
  const owedToMe = state.debts.filter(d => d.type === "owed");

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة دين</div>
        <div style={styles.formGrid}>
          <input placeholder="الاسم" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المتبقي" value={form.remaining} onChange={e => setForm(p => ({...p, remaining: e.target.value}))} style={styles.input(dark)} />
          <select value={form.type} onChange={e => setForm(p => ({...p, type: e.target.value}))} style={styles.input(dark)}>
            <option value="owe">أنا مدين</option>
            <option value="owed">مدين لي</option>
          </select>
          <input placeholder="ملاحظات" value={form.notes} onChange={e => setForm(p => ({...p, notes: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>
      {[{ label: "أنا مدين", items: iOwe, color: "#ff4d6d" }, { label: "مدين لي", items: owedToMe, color: "#00d97e" }].map(section => (
        <div key={section.label} style={styles.card(dark)}>
          <div style={{ ...styles.cardTitle(dark), color: section.color }}>{section.label} ({section.items.length})</div>
          {section.items.length === 0 ? <EmptyState dark={dark} msg="لا يوجد" /> : (
            section.items.map((d, rawIdx) => {
              const realIdx = state.debts.indexOf(d);
              const done = Number(d.remaining) <= 0;
              return (
                <div key={rawIdx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", background: dark ? "#121830" : "#f5f7ff", borderRadius: 10, marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{d.name}</div>
                    <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb" }}>{d.notes}</div>
                  </div>
                  <div style={{ textAlign: "left", display: "flex", gap: 8, alignItems: "center" }}>
                    <span style={{ color: done ? "#00d97e" : section.color, fontWeight: 700 }}>{done ? "مسوّى ✅" : fmt(d.remaining, sym)}</span>
                    {!done && (
                      <>
                        <input type="number" placeholder="دفعة" value={payAmt[realIdx] || ""} onChange={e => setPayAmt(p => ({...p, [realIdx]: e.target.value}))} style={{ ...styles.input(dark), width: 80, marginBottom: 0 }} />
                        <button onClick={() => pay(realIdx)} style={styles.primaryBtn2}>دفع</button>
                      </>
                    )}
                    <button onClick={() => edit(realIdx)} style={styles.editBtn}>✏️</button>
                    <button onClick={() => del(realIdx)} style={styles.delBtn}>🗑️</button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ))}
    </div>
  );
}

// ─── PROJECTS PAGE ────────────────────────────────────────────────────────────
function ProjectsPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", cost: "", monthly: "", startDate: "", notes: "" });
  const [editIdx, setEditIdx] = useState(-1);

  const save = () => {
    if (!form.name || !form.cost) return;
    const projects = [...state.projects];
    if (editIdx >= 0) projects[editIdx] = form;
    else projects.push({ ...form, id: Date.now() });
    update({ projects });
    setForm({ name: "", cost: "", monthly: "", startDate: "", notes: "" });
    setEditIdx(-1);
  };

  const del = (i) => update({ projects: state.projects.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.projects[i]); setEditIdx(i); };
  const totalMonthly = state.projects.reduce((s, p) => s + Number(p.monthly || 0), 0);

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة مشروع قادم</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم المشروع" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="التكلفة الكلية" value={form.cost} onChange={e => setForm(p => ({...p, cost: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="القسط الشهري المتوقع" value={form.monthly} onChange={e => setForm(p => ({...p, monthly: e.target.value}))} style={styles.input(dark)} />
          <input type="date" placeholder="تاريخ البدء" value={form.startDate} onChange={e => setForm(p => ({...p, startDate: e.target.value}))} style={styles.input(dark)} />
          <input placeholder="ملاحظات" value={form.notes} onChange={e => setForm(p => ({...p, notes: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>
      {totalMonthly > 0 && (
        <div style={{ ...styles.card(dark), borderTop: "3px solid #6c8eff" }}>
          <div style={{ color: "#6c8eff", fontWeight: 700 }}>⚠️ إجمالي الأقساط الشهرية المستقبلية: {fmt(totalMonthly, sym)}</div>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        {state.projects.length === 0 && <div style={styles.card(dark)}><EmptyState dark={dark} msg="لا توجد مشاريع قادمة" /></div>}
        {state.projects.map((p, i) => (
          <div key={i} style={styles.card(dark)}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>🏗️ {p.name}</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
              <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}><div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>التكلفة</div><div style={{ color: "#ffb74d", fontWeight: 700 }}>{fmt(p.cost, sym)}</div></div>
              <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}><div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>القسط الشهري</div><div style={{ color: "#6c8eff", fontWeight: 700 }}>{fmt(p.monthly, sym)}</div></div>
            </div>
            {p.startDate && <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb", marginBottom: 8 }}>📅 {p.startDate}</div>}
            {p.notes && <div style={{ fontSize: 13, color: dark ? "#7788aa" : "#667799", marginBottom: 8 }}>{p.notes}</div>}
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => edit(i)} style={styles.editBtn}>✏️</button>
              <button onClick={() => del(i)} style={styles.delBtn}>🗑️</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── CASHFLOW ─────────────────────────────────────────────────────────────────
function CashflowPage({ state, sym, fmt, netBalance, totalIncome, totalExpenses, totalLoanPayments }) {
  const dark = state.darkMode;
  const months = MONTHS_AR.map((m, i) => {
    const inc = totalIncome;
    const exp = totalExpenses + totalLoanPayments;
    return { month: m, income: inc, expense: exp, net: inc - exp };
  });

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        {[
          { label: "إجمالي الداخل", value: fmt(totalIncome, sym), color: "#00d97e" },
          { label: "إجمالي الخارج", value: fmt(totalExpenses + totalLoanPayments, sym), color: "#ff4d6d" },
          { label: "الصافي", value: fmt(netBalance, sym), color: netBalance >= 0 ? "#6c8eff" : "#ff4d6d" },
        ].map((k, i) => (
          <div key={i} style={{ ...styles.card(dark), borderTop: `3px solid ${k.color}`, textAlign: "center" }}>
            <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb", marginBottom: 8 }}>{k.label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>التدفق النقدي الشهري</div>
        <div style={{ overflowX: "auto" }}>
          <table style={styles.table}>
            <thead><tr style={{ color: dark ? "#556688" : "#8899bb", fontSize: 12 }}>
              <th style={styles.th}>الشهر</th><th style={styles.th}>الداخل</th><th style={styles.th}>الخارج</th><th style={styles.th}>الصافي</th>
            </tr></thead>
            <tbody>
              {months.map((m, i) => (
                <tr key={i} style={{ borderBottom: dark ? "1px solid #1e2845" : "1px solid #eef0ff" }}>
                  <td style={styles.td}>{m.month}</td>
                  <td style={{ ...styles.td, color: "#00d97e" }}>{fmt(m.income, sym)}</td>
                  <td style={{ ...styles.td, color: "#ff4d6d" }}>{fmt(m.expense, sym)}</td>
                  <td style={{ ...styles.td, color: m.net >= 0 ? "#6c8eff" : "#ff4d6d", fontWeight: 700 }}>{fmt(m.net, sym)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── ANALYTICS ────────────────────────────────────────────────────────────────
function AnalyticsPage({ state, sym, fmt, totalIncome, totalExpenses, netBalance, savingsRate, totalDebt }) {
  const dark = state.darkMode;
  const catTotals = {};
  EXPENSE_CATEGORIES.forEach(c => { catTotals[c] = 0; });
  state.expenses.forEach(e => { catTotals[e.category || "أخرى"] += Number(e.amount || 0); });
  const cats = Object.entries(catTotals).filter(([,v]) => v > 0).sort((a,b) => b[1]-a[1]);
  const colors = ["#6c8eff","#00d97e","#ffb74d","#f43f5e","#a855f7","#22d3ee","#fb923c","#4ade80","#e879f9","#facc15"];

  const debtRatio = totalIncome > 0 ? ((totalDebt / (totalIncome * 12)) * 100).toFixed(1) : 0;

  const recs = [];
  if (savingsRate < 10) recs.push("📌 نسبة الادخار أقل من 10% — حاول تقليل المصاريف المتغيرة");
  if (Number(debtRatio) > 200) recs.push("📌 نسبة الديون عالية جداً مقارنة بدخلك السنوي");
  if (totalExpenses > totalIncome * 0.8) recs.push("📌 مصاريفك تتجاوز 80% من دخلك — راجع الميزانية");
  if (state.loans.length > 3) recs.push("📌 لديك أكثر من 3 قروض — فكر في دمجها");
  if (recs.length === 0) recs.push("✅ وضعك المالي جيد — استمر في الادخار والتخطيط");

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16, marginBottom: 24 }}>
        {[
          { label: "نسبة الادخار", value: `${savingsRate}%`, color: "#00d97e" },
          { label: "نسبة الديون للدخل", value: `${debtRatio}%`, color: "#ff4d6d" },
          { label: "صافي الرصيد", value: fmt(netBalance, sym), color: netBalance >= 0 ? "#6c8eff" : "#ff4d6d" },
        ].map((k, i) => (
          <div key={i} style={{ ...styles.card(dark), textAlign: "center" }}>
            <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb", marginBottom: 8 }}>{k.label}</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={styles.card(dark)}>
          <div style={styles.cardTitle(dark)}>توزيع المصاريف بالفئات</div>
          {cats.length === 0 ? <EmptyState dark={dark} msg="لا مصاريف" /> : cats.map(([cat, val], i) => (
            <div key={cat} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, fontSize: 13 }}>
                <span>{cat}</span>
                <span style={{ color: colors[i % colors.length] }}>{fmt(val, sym)} ({totalExpenses > 0 ? ((val/totalExpenses)*100).toFixed(1) : 0}%)</span>
              </div>
              <div style={{ height: 8, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 4 }}>
                <div style={{ height: "100%", width: `${totalExpenses > 0 ? (val/totalExpenses)*100 : 0}%`, background: colors[i % colors.length], borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>

        <div style={styles.card(dark)}>
          <div style={styles.cardTitle(dark)}>توصيات ذكية</div>
          {recs.map((r, i) => (
            <div key={i} style={{ padding: "10px 14px", background: dark ? "#121830" : "#f0f4ff", borderRadius: 10, marginBottom: 8, fontSize: 13, lineHeight: 1.6 }}>{r}</div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── FORECAST ─────────────────────────────────────────────────────────────────
function ForecastPage({ state, sym, fmt, totalFixedIncome, totalExpenses, totalLoanPayments }) {
  const dark = state.darkMode;
  const completedSavings = state.completedInstallments.reduce((s, c) => s + Number(c.amount || 0), 0);
  const projectsCost = state.projects.reduce((s, p) => s + Number(p.monthly || 0), 0);
  const netMonthly = totalFixedIncome - totalExpenses - totalLoanPayments;

  const periods = [
    { label: "1 شهر", months: 1 },
    { label: "3 أشهر", months: 3 },
    { label: "6 أشهر", months: 6 },
    { label: "سنة", months: 12 },
    { label: "سنتان", months: 24 },
    { label: "5 سنوات", months: 60 },
  ];

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>افتراضات التنبؤ</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          {[
            { label: "الدخل الثابت الشهري", value: fmt(totalFixedIncome, sym), color: "#00d97e" },
            { label: "المصاريف الشهرية", value: fmt(totalExpenses, sym), color: "#ff4d6d" },
            { label: "أقساط القروض", value: fmt(totalLoanPayments, sym), color: "#ffb74d" },
            { label: "توفير من أقساط منتهية", value: fmt(completedSavings, sym), color: "#a855f7" },
            { label: "التزامات مشاريع جديدة", value: fmt(projectsCost, sym), color: "#f43f5e" },
          ].map((k, i) => (
            <div key={i} style={{ padding: "10px 14px", background: dark ? "#121830" : "#f0f4ff", borderRadius: 10 }}>
              <div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb", marginBottom: 4 }}>{k.label}</div>
              <div style={{ fontWeight: 700, color: k.color }}>{k.value}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>التنبؤات المالية</div>
        <div style={{ overflowX: "auto" }}>
          <table style={styles.table}>
            <thead><tr style={{ color: dark ? "#556688" : "#8899bb", fontSize: 12 }}>
              <th style={styles.th}>الفترة</th>
              <th style={styles.th}>الدخل المتوقع</th>
              <th style={styles.th}>المصاريف المتوقعة</th>
              <th style={styles.th}>الفارق</th>
              <th style={styles.th}>التوفير التراكمي</th>
            </tr></thead>
            <tbody>
              {periods.map(p => {
                const income = totalFixedIncome * p.months;
                const exp = (totalExpenses + totalLoanPayments) * p.months;
                const diff = income - exp;
                const savings = netMonthly * p.months + completedSavings * p.months - projectsCost * p.months;
                return (
                  <tr key={p.label} style={{ borderBottom: dark ? "1px solid #1e2845" : "1px solid #eef0ff" }}>
                    <td style={{ ...styles.td, fontWeight: 700 }}>{p.label}</td>
                    <td style={{ ...styles.td, color: "#00d97e" }}>{fmt(income, sym)}</td>
                    <td style={{ ...styles.td, color: "#ff4d6d" }}>{fmt(exp, sym)}</td>
                    <td style={{ ...styles.td, color: diff >= 0 ? "#6c8eff" : "#ff4d6d", fontWeight: 700 }}>{fmt(diff, sym)}</td>
                    <td style={{ ...styles.td, color: savings >= 0 ? "#00d97e" : "#ff4d6d", fontWeight: 700 }}>{fmt(savings, sym)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── ADVISOR ─────────────────────────────────────────────────────────────────
function AdvisorPage({ state, sym, netBalance, totalIncome, totalExpenses, savingsRate, totalDebt }) {
  const dark = state.darkMode;
  const [messages, setMessages] = useState([
    { role: "assistant", text: `مرحباً! أنا مستشارك المالي الذكي 🤖\n\nوضعك المالي الحالي:\n• الدخل الشهري: ${fmt(totalIncome, sym)}\n• المصاريف: ${fmt(totalExpenses, sym)}\n• الرصيد الصافي: ${fmt(netBalance, sym)}\n• نسبة الادخار: ${savingsRate}%\n\nكيف يمكنني مساعدتك اليوم؟` }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async () => {
    if (!input.trim() || loading) return;
    const userMsg = input.trim();
    setInput("");
    setMessages(p => [...p, { role: "user", text: userMsg }]);
    setLoading(true);

    try {
      const systemPrompt = `أنت مستشار مالي ذكي باللغة العربية. بيانات المستخدم المالية:
- الدخل الشهري الثابت: ${fmt(totalIncome, sym)}
- المصاريف الشهرية: ${fmt(totalExpenses, sym)}
- الرصيد الصافي: ${fmt(netBalance, sym)}
- نسبة الادخار: ${savingsRate}%
- إجمالي الديون: ${fmt(totalDebt, sym)}
- عدد القروض: ${state.loans.length}
- عدد الأهداف: ${state.goals.length}
- عدد المشاريع القادمة: ${state.projects.length}
قدم نصائح مالية مخصصة وعملية بناءً على هذه البيانات. الرد بالعربية فقط، موجز ومفيد.`;

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: systemPrompt,
          messages: [...messages.filter(m => m.role !== "assistant" || messages.indexOf(m) > 0).map(m => ({ role: m.role, content: m.text })), { role: "user", content: userMsg }]
        })
      });
      const data = await res.json();
      const reply = data.content?.[0]?.text || "عذراً، حدث خطأ.";
      setMessages(p => [...p, { role: "assistant", text: reply }]);
    } catch {
      setMessages(p => [...p, { role: "assistant", text: "عذراً، حدث خطأ في الاتصال." }]);
    }
    setLoading(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 140px)" }}>
      <div style={{ flex: 1, overflowY: "auto", padding: "0 0 16px 0", display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-start" : "flex-end" }}>
            <div style={{ maxWidth: "75%", padding: "12px 16px", borderRadius: m.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px", background: m.role === "user" ? (dark ? "#1a2845" : "#e0e8ff") : (dark ? "#162035" : "#f0f4ff"), color: dark ? "#d8e0ff" : "#1a2040", fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-wrap", border: m.role === "assistant" ? `1px solid ${dark ? "#1e2845" : "#dde4ff"}` : "none" }}>
              {m.text}
            </div>
          </div>
        ))}
        {loading && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <div style={{ padding: "12px 20px", borderRadius: "16px 16px 16px 4px", background: dark ? "#162035" : "#f0f4ff", color: "#6c8eff" }}>⏳ جاري التحليل...</div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      <div style={{ display: "flex", gap: 10, padding: "12px 0 0" }}>
        <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="اسألني عن وضعك المالي..." style={{ ...styles.input(dark), flex: 1, marginBottom: 0 }} />
        <button onClick={send} disabled={loading} style={styles.primaryBtn}>إرسال</button>
      </div>
    </div>
  );
}

// ─── CHARITY ─────────────────────────────────────────────────────────────────
function CharityPage({ state, update, sym, fmt, totalIncome }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", amount: "", date: "", notes: "" });
  const zakat = totalIncome * 12 * 0.025;
  const totalCharity = state.charities.reduce((s, c) => s + Number(c.amount || 0), 0);
  const charityRate = totalIncome > 0 ? ((totalCharity / (totalIncome * 12)) * 100).toFixed(2) : 0;

  const save = () => {
    if (!form.name || !form.amount) return;
    update({ charities: [...state.charities, { ...form, id: Date.now() }] });
    setForm({ name: "", amount: "", date: "", notes: "" });
  };

  const del = (i) => update({ charities: state.charities.filter((_, idx) => idx !== i) });

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 20 }}>
        {[
          { label: "زكاة مقترحة (2.5%)", value: fmt(zakat, sym), color: "#00d97e" },
          { label: "إجمالي ما دُفع", value: fmt(totalCharity, sym), color: "#a855f7" },
          { label: "نسبة الخيري من الدخل", value: `${charityRate}%`, color: "#ffb74d" },
        ].map((k, i) => (
          <div key={i} style={{ ...styles.card(dark), textAlign: "center", borderTop: `3px solid ${k.color}` }}>
            <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb", marginBottom: 8 }}>{k.label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>تسجيل تبرع</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم الجهة / النوع" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} style={styles.input(dark)} />
          <input type="date" value={form.date} onChange={e => setForm(p => ({...p, date: e.target.value}))} style={styles.input(dark)} />
          <input placeholder="ملاحظات" value={form.notes} onChange={e => setForm(p => ({...p, notes: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>إضافة</button>
      </div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>سجل التبرعات</div>
        {state.charities.length === 0 ? <EmptyState dark={dark} msg="لا سجلات بعد" /> : (
          state.charities.map((c, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", background: dark ? "#121830" : "#f0f4ff", borderRadius: 10, marginBottom: 8 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb" }}>{c.date} {c.notes && `• ${c.notes}`}</div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ color: "#00d97e", fontWeight: 700 }}>{fmt(c.amount, sym)}</span>
                <button onClick={() => del(i)} style={styles.delBtn}>🗑️</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── INVESTMENTS ──────────────────────────────────────────────────────────────
function InvestmentsPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", capital: "", current: "", type: "" });
  const [editIdx, setEditIdx] = useState(-1);

  const save = () => {
    if (!form.name || !form.capital) return;
    const investments = [...state.investments];
    if (editIdx >= 0) investments[editIdx] = form;
    else investments.push({ ...form, id: Date.now() });
    update({ investments });
    setForm({ name: "", capital: "", current: "", type: "" });
    setEditIdx(-1);
  };

  const del = (i) => update({ investments: state.investments.filter((_, idx) => idx !== i) });
  const edit = (i) => { setForm(state.investments[i]); setEditIdx(i); };

  const totalCapital = state.investments.reduce((s, i) => s + Number(i.capital || 0), 0);
  const totalCurrent = state.investments.reduce((s, i) => s + Number(i.current || i.capital || 0), 0);
  const totalReturn = totalCurrent - totalCapital;

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 20 }}>
        {[
          { label: "رأس المال الكلي", value: fmt(totalCapital, sym), color: "#6c8eff" },
          { label: "القيمة الحالية", value: fmt(totalCurrent, sym), color: "#00d97e" },
          { label: "العائد الكلي", value: fmt(totalReturn, sym), color: totalReturn >= 0 ? "#00d97e" : "#ff4d6d" },
        ].map((k, i) => (
          <div key={i} style={{ ...styles.card(dark), textAlign: "center", borderTop: `3px solid ${k.color}` }}>
            <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb", marginBottom: 8 }}>{k.label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>إضافة استثمار</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم الاستثمار" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="رأس المال" value={form.capital} onChange={e => setForm(p => ({...p, capital: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="القيمة الحالية" value={form.current} onChange={e => setForm(p => ({...p, current: e.target.value}))} style={styles.input(dark)} />
          <input placeholder="النوع (أسهم، عقار...)" value={form.type} onChange={e => setForm(p => ({...p, type: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>{editIdx >= 0 ? "تحديث" : "إضافة"}</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        {state.investments.length === 0 && <div style={styles.card(dark)}><EmptyState dark={dark} msg="لا استثمارات بعد" /></div>}
        {state.investments.map((inv, i) => {
          const ret = Number(inv.current || inv.capital) - Number(inv.capital);
          const pct = Number(inv.capital) > 0 ? (ret / Number(inv.capital) * 100).toFixed(1) : 0;
          return (
            <div key={i} style={{ ...styles.card(dark), borderTop: `3px solid ${ret >= 0 ? "#00d97e" : "#ff4d6d"}` }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>{inv.name}</div>
              <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb", marginBottom: 12 }}>{inv.type}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}><div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>رأس المال</div><div style={{ color: "#6c8eff" }}>{fmt(inv.capital, sym)}</div></div>
                <div style={{ ...styles.miniStat, background: dark ? "#121830" : "#f0f4ff" }}><div style={{ fontSize: 11, color: dark ? "#556688" : "#8899bb" }}>القيمة الحالية</div><div style={{ color: "#00d97e" }}>{fmt(inv.current || inv.capital, sym)}</div></div>
              </div>
              <div style={{ textAlign: "center", marginTop: 12, fontWeight: 800, color: ret >= 0 ? "#00d97e" : "#ff4d6d", fontSize: 18 }}>
                {ret >= 0 ? "+" : ""}{fmt(ret, sym)} ({pct}%)
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button onClick={() => edit(i)} style={styles.editBtn}>✏️</button>
                <button onClick={() => del(i)} style={styles.delBtn}>🗑️</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── PERSONALITY ─────────────────────────────────────────────────────────────
function PersonalityPage({ state, sym, savingsRate, totalDebt, totalIncome, netBalance }) {
  const dark = state.darkMode;
  let type = "", desc = "", icon = "", color = "";

  if (savingsRate >= 30 && totalDebt < totalIncome * 6) { type = "المستثمر الحكيم"; desc = "أنت تدير أموالك بحكمة عالية. نسبة ادخارك ممتازة وديونك تحت السيطرة."; icon = "🦁"; color = "#00d97e"; }
  else if (savingsRate >= 15) { type = "المخطط المتوازن"; desc = "وضعك المالي جيد. تحافظ على توازن بين الإنفاق والادخار."; icon = "🦊"; color = "#6c8eff"; }
  else if (savingsRate >= 5) { type = "المنفق الحذر"; desc = "تنفق معقولاً لكن يمكنك تحسين نسبة الادخار أكثر."; icon = "🐧"; color = "#ffb74d"; }
  else if (netBalance < 0) { type = "المنفق بالزيادة"; desc = "مصاريفك تتجاوز دخلك. راجع ميزانيتك فوراً وقلل المصاريف."; icon = "🦈"; color = "#ff4d6d"; }
  else { type = "المبتدئ المالي"; desc = "أنت في بداية رحلتك المالية. ابدأ بوضع ميزانية واضحة وهدف ادخار شهري."; icon = "🐣"; color = "#a855f7"; }

  const metrics = [
    { label: "نسبة الادخار", value: `${savingsRate}%`, max: 50, current: Math.min(50, Number(savingsRate)), color: "#00d97e" },
    { label: "ضغط الديون", value: totalIncome > 0 ? `${((totalDebt/(totalIncome*12))*100).toFixed(0)}%` : "0%", max: 100, current: Math.min(100, totalIncome > 0 ? (totalDebt/(totalIncome*12))*100 : 0), color: "#ff4d6d", invert: true },
    { label: "الاستقرار المالي", value: netBalance >= 0 ? "إيجابي" : "سالب", max: 100, current: netBalance >= 0 ? 75 : 25, color: "#6c8eff" },
  ];

  return (
    <div>
      <div style={{ ...styles.card(dark), textAlign: "center", borderTop: `4px solid ${color}` }}>
        <div style={{ fontSize: 72, marginBottom: 16 }}>{icon}</div>
        <div style={{ fontSize: 28, fontWeight: 900, color, marginBottom: 12 }}>{type}</div>
        <div style={{ fontSize: 15, color: dark ? "#8899cc" : "#5566aa", lineHeight: 1.8, maxWidth: 500, margin: "0 auto" }}>{desc}</div>
      </div>

      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>مؤشرات شخصيتك المالية</div>
        {metrics.map((m, i) => (
          <div key={i} style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontWeight: 600 }}>{m.label}</span>
              <span style={{ color: m.color, fontWeight: 700 }}>{m.value}</span>
            </div>
            <div style={{ height: 10, background: dark ? "#1e2845" : "#e8ecff", borderRadius: 5 }}>
              <div style={{ height: "100%", width: `${m.invert ? 100 - m.current : m.current}%`, background: m.color, borderRadius: 5, transition: "width 0.8s" }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── COMPLETED INSTALLMENTS ────────────────────────────────────────────────
function CompletedPage({ state, update, sym, fmt }) {
  const dark = state.darkMode;
  const [form, setForm] = useState({ name: "", amount: "", endDate: "" });

  const save = () => {
    if (!form.name || !form.amount) return;
    update({ completedInstallments: [...state.completedInstallments, { ...form, id: Date.now() }] });
    setForm({ name: "", amount: "", endDate: "" });
  };

  const del = (i) => update({ completedInstallments: state.completedInstallments.filter((_, idx) => idx !== i) });
  const total = state.completedInstallments.reduce((s, c) => s + Number(c.amount || 0), 0);

  return (
    <div>
      <div style={{ ...styles.card(dark), borderTop: "3px solid #00d97e" }}>
        <div style={{ textAlign: "center", color: "#00d97e", fontWeight: 800, fontSize: 18 }}>
          💰 مبلغ سيتحرر مستقبلاً: {fmt(total, sym)} / شهر
        </div>
      </div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>تسجيل قسط سينتهي</div>
        <div style={styles.formGrid}>
          <input placeholder="اسم القسط" value={form.name} onChange={e => setForm(p => ({...p, name: e.target.value}))} style={styles.input(dark)} />
          <input type="number" placeholder="المبلغ الشهري" value={form.amount} onChange={e => setForm(p => ({...p, amount: e.target.value}))} style={styles.input(dark)} />
          <input type="date" placeholder="تاريخ الانتهاء" value={form.endDate} onChange={e => setForm(p => ({...p, endDate: e.target.value}))} style={styles.input(dark)} />
        </div>
        <button onClick={save} style={styles.primaryBtn}>إضافة</button>
      </div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>الأقساط المنتهية</div>
        {state.completedInstallments.length === 0 ? <EmptyState dark={dark} msg="لا سجلات بعد" /> : (
          state.completedInstallments.map((c, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", background: dark ? "#121830" : "#f0f4ff", borderRadius: 10, marginBottom: 8 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{c.name}</div>
                {c.endDate && <div style={{ fontSize: 12, color: dark ? "#556688" : "#8899bb" }}>ينتهي: {c.endDate}</div>}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ color: "#00d97e", fontWeight: 700 }}>{fmt(c.amount, sym)}/شهر</span>
                <button onClick={() => del(i)} style={styles.delBtn}>🗑️</button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── SYNC PAGE ────────────────────────────────────────────────────────────────
function SyncPage({ state, update, syncing, setSyncing, syncMsg, setSyncMsg }) {
  const dark = state.darkMode;
  const handleSave = async () => {
    setSyncing(true);
    const ok = await saveToCloud({ ...state, lastSaved: new Date().toISOString() });
    update({ lastSaved: new Date().toISOString() });
    setSyncMsg(ok ? "✅ تم الحفظ على السحابة" : "❌ فشل الحفظ");
    setSyncing(false);
    setTimeout(() => setSyncMsg(""), 3000);
  };
  const handleLoad = async () => {
    setSyncing(true);
    const data = await loadFromCloud();
    if (data) { update(data); setSyncMsg("✅ تم التحميل من السحابة"); }
    else setSyncMsg("❌ لا توجد بيانات محفوظة");
    setSyncing(false);
    setTimeout(() => setSyncMsg(""), 3000);
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `AMS_backup_${new Date().toLocaleDateString("ar")}.json`; a.click();
  };
  const importData = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try { const data = JSON.parse(ev.target.result); update(data); setSyncMsg("✅ تم الاستيراد"); } catch { setSyncMsg("❌ ملف غير صحيح"); }
    };
    reader.readAsText(file);
  };

  return (
    <div>
      {syncMsg && <div style={{ ...styles.alert, background: syncMsg.startsWith("✅") ? "#00d97e22" : "#ff4d6d22", color: syncMsg.startsWith("✅") ? "#00d97e" : "#ff4d6d", border: "none", marginBottom: 16 }}>{syncMsg}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        {[
          { label: "حفظ على السحابة", icon: "☁️", action: handleSave, color: "#6c8eff" },
          { label: "تحميل من السحابة", icon: "⬇️", action: handleLoad, color: "#00d97e" },
          { label: "تصدير JSON", icon: "📤", action: exportData, color: "#ffb74d" },
        ].map((btn, i) => (
          <div key={i} style={styles.card(dark)}>
            <div style={{ fontSize: 40, textAlign: "center", marginBottom: 12 }}>{btn.icon}</div>
            <button onClick={btn.action} disabled={syncing} style={{ ...styles.primaryBtn, background: btn.color, width: "100%", textAlign: "center" }}>{syncing ? "جاري..." : btn.label}</button>
          </div>
        ))}
        <div style={styles.card(dark)}>
          <div style={{ fontSize: 40, textAlign: "center", marginBottom: 12 }}>📥</div>
          <label style={{ ...styles.primaryBtn, background: "#a855f7", display: "block", textAlign: "center", cursor: "pointer" }}>
            استيراد JSON
            <input type="file" accept=".json" onChange={importData} style={{ display: "none" }} />
          </label>
        </div>
      </div>
      <div style={styles.card(dark)}>
        <div style={{ color: dark ? "#556688" : "#8899bb", fontSize: 13 }}>آخر حفظ: {state.lastSaved ? new Date(state.lastSaved).toLocaleString("ar") : "لم يُحفظ"}</div>
        <div style={{ color: dark ? "#445577" : "#aabbcc", fontSize: 12, marginTop: 4 }}>⚡ الحفظ التلقائي يعمل عند كل تغيير</div>
      </div>
    </div>
  );
}

// ─── SETTINGS ─────────────────────────────────────────────────────────────────
function SettingsPage({ state, update, pinInput, setPinInput, showPinModal, setShowPinModal }) {
  const dark = state.darkMode;
  const [newPin, setNewPin] = useState("");

  return (
    <div>
      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>العملة</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
          {CURRENCIES.map(c => (
            <button key={c.code} onClick={() => update({ currency: c })} style={{ padding: "10px 14px", borderRadius: 10, border: state.currency.code === c.code ? "2px solid #6c8eff" : `1px solid ${dark ? "#1e2845" : "#dde4ff"}`, background: state.currency.code === c.code ? (dark ? "#1a2845" : "#e0e8ff") : (dark ? "#121830" : "#f5f7ff"), color: state.currency.code === c.code ? "#6c8eff" : (dark ? "#8899cc" : "#556080"), cursor: "pointer", fontFamily: "inherit" }}>
              <div style={{ fontWeight: 700 }}>{c.symbol}</div>
              <div style={{ fontSize: 11, marginTop: 2 }}>{c.name}</div>
            </button>
          ))}
        </div>
      </div>

      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>حجم الخط</div>
        <div style={{ display: "flex", gap: 10 }}>
          {[["sm", "صغير"], ["md", "متوسط"], ["lg", "كبير"]].map(([size, label]) => (
            <button key={size} onClick={() => update({ fontSize: size })} style={{ padding: "8px 20px", borderRadius: 8, border: state.fontSize === size ? "2px solid #6c8eff" : `1px solid ${dark ? "#1e2845" : "#dde4ff"}`, background: state.fontSize === size ? (dark ? "#1a2845" : "#e0e8ff") : "transparent", color: state.fontSize === size ? "#6c8eff" : (dark ? "#8899cc" : "#556080"), cursor: "pointer", fontFamily: "inherit" }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>🔐 الحماية بـ PIN</div>
        <div style={{ marginBottom: 12, color: dark ? "#8899cc" : "#556080", fontSize: 13 }}>
          {state.pinEnabled ? "✅ الحماية مفعّلة" : "الحماية غير مفعّلة"}
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <input type="password" maxLength={4} placeholder="PIN جديد (4 أرقام)" value={newPin} onChange={e => setNewPin(e.target.value.replace(/\D/g,""))} style={{ ...styles.input(dark), width: 160, marginBottom: 0 }} />
          <button onClick={() => { if (newPin.length === 4) { update({ pin: newPin, pinEnabled: true }); setNewPin(""); } }} style={styles.primaryBtn}>تفعيل</button>
          {state.pinEnabled && <button onClick={() => update({ pin: "", pinEnabled: false })} style={{ ...styles.primaryBtn, background: "#ff4d6d" }}>إلغاء</button>}
        </div>
      </div>

      <div style={styles.card(dark)}>
        <div style={styles.cardTitle(dark)}>الوضع</div>
        <button onClick={() => update({ darkMode: !state.darkMode })} style={styles.primaryBtn}>
          {state.darkMode ? "☀️ التبديل للوضع النهاري" : "🌙 التبديل للوضع الليلي"}
        </button>
      </div>

      <div style={{ ...styles.card(dark), borderTop: "3px solid #ff4d6d" }}>
        <div style={styles.cardTitle(dark)}>⚠️ حذف كل البيانات</div>
        <button onClick={() => { if (window.confirm("هل أنت متأكد؟ لا يمكن التراجع!")) { localStorage.clear(); window.location.reload(); } }} style={{ ...styles.primaryBtn, background: "#ff4d6d" }}>حذف الكل</button>
      </div>
    </div>
  );
}

// ─── HELPER COMPONENTS ────────────────────────────────────────────────────────
function EmptyState({ dark, msg }) {
  return <div style={{ textAlign: "center", padding: "30px 0", color: dark ? "#445577" : "#aab0cc", fontSize: 14 }}>📭 {msg}</div>;
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const styles = {
  root: { display: "flex", minHeight: "100vh", fontFamily: "'Noto Sans Arabic', 'Cairo', 'Tajawal', sans-serif", direction: "rtl" },
  sidebar: { width: 220, minHeight: "100vh", display: "flex", flexDirection: "column", position: "sticky", top: 0, overflowY: "auto", flexShrink: 0 },
  logo: { padding: "20px 16px 16px", borderBottom: "1px solid transparent", marginBottom: 8 },
  logoText: { display: "block", fontSize: 32, fontWeight: 900, background: "linear-gradient(135deg, #6c8eff, #a855f7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", letterSpacing: 2 },
  logoSub: { display: "block", fontSize: 11, color: "#445577", letterSpacing: 1, marginTop: -4 },
  nav: { flex: 1, padding: "4px 8px", display: "flex", flexDirection: "column", gap: 2 },
  navBtn: { display: "flex", alignItems: "center", padding: "9px 12px", borderRadius: 10, border: "none", cursor: "pointer", fontSize: 13, transition: "all 0.15s", textAlign: "right", width: "100%", fontFamily: "inherit" },
  main: { flex: 1, display: "flex", flexDirection: "column", minHeight: "100vh", overflow: "hidden" },
  topbar: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 20px", position: "sticky", top: 0, zIndex: 10 },
  pageContent: { flex: 1, overflowY: "auto", padding: "20px" },
  card: (dark) => ({ background: dark ? "#0f1628" : "#ffffff", border: `1px solid ${dark ? "#1e2845" : "#e8ecff"}`, borderRadius: 14, padding: "18px 20px", marginBottom: 16, boxShadow: dark ? "0 2px 12px #00000040" : "0 2px 12px #0000000a" }),
  cardTitle: (dark) => ({ fontSize: 15, fontWeight: 700, color: dark ? "#c9d6ff" : "#1a2040", marginBottom: 16 }),
  input: (dark) => ({ background: dark ? "#0a0e1a" : "#f5f7ff", border: `1px solid ${dark ? "#1e2845" : "#dde4ff"}`, borderRadius: 9, padding: "9px 13px", color: dark ? "#c9d6ff" : "#1a2040", fontSize: 14, fontFamily: "inherit", outline: "none", marginBottom: 0, width: "100%", boxSizing: "border-box" }),
  select: (dark) => ({ background: dark ? "#0a0e1a" : "#f5f7ff", border: `1px solid ${dark ? "#1e2845" : "#dde4ff"}`, borderRadius: 9, padding: "7px 12px", color: dark ? "#c9d6ff" : "#1a2040", fontSize: 13, fontFamily: "inherit", cursor: "pointer" }),
  primaryBtn: { background: "linear-gradient(135deg, #6c8eff, #a855f7)", color: "#fff", border: "none", borderRadius: 9, padding: "10px 20px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 14, marginTop: 12 },
  primaryBtn2: { background: "#6c8eff", color: "#fff", border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700 },
  editBtn: { background: "#1a2845", color: "#6c8eff", border: "none", borderRadius: 7, padding: "5px 10px", cursor: "pointer", fontSize: 13 },
  delBtn: { background: "#2a0e18", color: "#ff4d6d", border: "none", borderRadius: 7, padding: "5px 10px", cursor: "pointer", fontSize: 13 },
  iconBtn: (dark) => ({ background: dark ? "#1a2845" : "#e8ecff", border: "none", borderRadius: 8, padding: "6px 10px", cursor: "pointer", fontSize: 16 }),
  formGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 4 },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { padding: "8px 12px", textAlign: "right", fontWeight: 600 },
  td: { padding: "10px 12px", fontSize: 13 },
  badge: { padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 },
  alert: { padding: "8px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600 },
  miniStat: { padding: "8px 12px", borderRadius: 8 },
  pinScreen: { display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" },
  pinBox: { display: "flex", flexDirection: "column", alignItems: "center", padding: 40 },
  pinBtn: { padding: "14px", border: "none", borderRadius: 10, cursor: "pointer", fontSize: 18, fontWeight: 700, fontFamily: "inherit" },
};
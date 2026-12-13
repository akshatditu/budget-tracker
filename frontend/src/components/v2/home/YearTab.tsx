import { useState } from "react";
import { Download } from "lucide-react";
import { exportCsv, exportXlsx, slug, type ExportTable } from "../../../lib/export";
import { money, MONTH_NAMES, MONTH_SHORT } from "../../../lib/format";
import type { BudgetCategory, V2Year, V2YearCategory } from "../../../types/api";
import CategoryTile from "../CategoryTile";
import { C, CARD, H2 } from "./tokens";

type ById = Map<number, BudgetCategory>;

/** Share of `year` gone by today: 0 for a future year, 1 for a past one. */
function yearElapsed(year: number): number {
  const now = new Date();
  if (year < now.getFullYear()) return 1;
  if (year > now.getFullYear()) return 0;
  const start = new Date(year, 0, 1).getTime();
  return (now.getTime() - start) / (new Date(year + 1, 0, 1).getTime() - start);
}

/** Compact INR for chart labels (₹2.8L, ₹45K). */
function compact(v: number): string {
  const unit = (x: number, s: string) => `₹${(Math.round(x * 100) / 100).toFixed(2).replace(/\.?0+$/, "")}${s}`;
  if (v >= 1e7) return unit(v / 1e7, "Cr");
  if (v >= 1e5) return unit(v / 1e5, "L");
  if (v >= 1e3) return unit(v / 1e3, "K");
  return `₹${Math.round(v)}`;
}

const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** Home's Year tab: how much of the income was kept, spending by month, savings goals,
 *  annual budgets against the share of the year gone, and export. */
export default function YearTab({ yv, byId, onPickMonth }: { yv: V2Year; byId: ById; onPickMonth: (m: number) => void }) {
  const year = yv.year;
  const now = new Date();
  // Months that have started: all for a past year, none for a future one.
  const current = year === now.getFullYear() ? now.getMonth() + 1 : year < now.getFullYear() ? 13 : 0;

  return (
    // Web: chart and savings goals side by side above annual budgets. Mobile: one column,
    // with annual budgets before savings goals.
    <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-stretch lg:gap-5">
      <div className="lg:basis-full"><Kept yv={yv} current={current} /></div>
      <SpendingByMonth yv={yv} current={current} onPickMonth={onPickMonth} />
      <div className="order-1 lg:order-none lg:flex lg:flex-[1_1_360px]"><Goals yv={yv} byId={byId} /></div>
      <div className="lg:basis-full"><AnnualBudgets yv={yv} byId={byId} /></div>
      <div className="order-2 lg:order-none lg:basis-full"><ExportYear yv={yv} byId={byId} /></div>
    </div>
  );
}

/* ---------- Hero: share of income kept ---------- */

function Kept({ yv, current }: { yv: V2Year; current: number }) {
  const { spent, saved: invested, income, spending_plan: plan } = yv.totals;
  const overPlan = spent - plan;
  const free = Math.max(income - spent - invested, 0);
  // When more went out than came in, shares are of what went out so the bar still adds up.
  const base = Math.max(income, spent + invested);
  const kept = income > 0 ? Math.round(((income - spent) / income) * 100) : null;
  const label = current > 0 && current <= 12 ? `${yv.year} so far` : String(yv.year);
  const parts = [
    { name: "Spent", value: spent, color: "var(--accent)" },
    { name: "Invested", value: invested, color: C.violet },
    { name: "Not yet assigned", value: free, color: "color-mix(in srgb, var(--faint) 45%, var(--surface2))" },
  ];

  return (
    <section aria-label={label} className={CARD}>
      <p className="text-[13px] font-bold text-dim lg:text-[14px]">{label}</p>
      <div className="mt-2 flex flex-col gap-1 lg:mt-1 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
        <div className="lg:flex lg:items-baseline lg:gap-4">
          <span className="text-[48px] font-extrabold leading-none tracking-tight tabular-nums lg:text-[60px]">{kept == null ? "–" : `${kept}%`}</span>
          <p className="mt-2.5 text-[14px] text-dim lg:mt-0 lg:text-[17px]">
            {kept == null ? "No income logged yet." : <>of your income kept, not spent<span className="lg:hidden">. You earned <strong className="tabular-nums text-ink">{money(income)}</strong>.</span></>}
          </p>
        </div>
        {income > 0 && (
          <div className="hidden text-right lg:block">
            <p className="text-[13px] text-dim">Earned this year</p>
            <p className="mt-0.5 text-[22px] font-extrabold tabular-nums">{money(income)}</p>
          </div>
        )}
      </div>

      {base > 0 && (
        <>
          <div className="mt-4 flex h-3 gap-[3px] overflow-hidden rounded-full lg:mt-5 lg:h-4">
            {parts.filter((p) => p.value > 0).map((p) => (
              <div key={p.name} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / base) * 100}%`, background: p.color }} />
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-2 lg:mt-5 lg:grid lg:grid-cols-3">
            {parts.map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-2 lg:block">
                <span className="flex items-center gap-2 text-[14px] text-dim lg:text-[13px]">
                  <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} />
                  {p.name} · {pctOf(p.value, base)}%
                </span>
                <span className="text-[14px] font-extrabold tabular-nums lg:mt-1 lg:block lg:pl-[18px] lg:text-[18px]">{money(p.value)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {plan > 0 && (
        <p className="mt-4 border-t pt-3.5 text-[14px] text-dim lg:mt-5 lg:text-[15px]" style={{ borderColor: C.divider }}>
          Spending <strong className="tabular-nums text-ink">{money(spent)}</strong> of your <strong className="tabular-nums text-ink">{money(plan)}</strong> plan for {yv.year}
          {overPlan > 0
            ? <>, <strong className="tabular-nums" style={{ color: C.over }}>{money(overPlan)} over</strong>{current <= 12 ? " with time still to go" : ""}.</>
            : <>, <strong className="tabular-nums text-ink">{money(-overPlan)} left</strong>.</>}
        </p>
      )}
    </section>
  );
}

/* ---------- Spending by month ---------- */

function SpendingByMonth({ yv, current, onPickMonth }: { yv: V2Year; current: number; onPickMonth: (m: number) => void }) {
  const spent = yv.months.map((m) => m.spent);
  const max = Math.max(...spent, 0);
  const finished = yv.months.filter((m) => m.month < current && m.spent > 0);
  const avg = finished.length ? finished.reduce((a, m) => a + m.spent, 0) / finished.length : null;
  // The biggest month is only worth naming once it's done.
  const top = finished.length ? finished.reduce((a, m) => (m.spent > a.spent ? m : a)) : null;
  const partial = current >= 1 && current <= 12 ? current : null;

  let note = "No spending yet.";
  if (top && avg != null) {
    note = finished.length > 1
      ? `${MONTH_NAMES[top.month - 1]} was your biggest month. A typical month is about ${compact(avg)}.`
      : `${MONTH_NAMES[top.month - 1]} is the only finished month so far.`;
  } else if (max > 0) note = "The first month is still going.";

  return (
    <section aria-label="Spending by month" className={`${CARD} flex min-w-0 flex-col lg:flex-[2_1_520px]`}>
      <h2 className={H2}>Spending by month</h2>
      <p className="mt-1 text-[13px] text-dim lg:text-[14px]">{note}</p>
      {max > 0 && (
        <>
          <div className="relative mt-6 flex h-[140px] items-end gap-1.5 lg:mt-8 lg:h-[170px] lg:gap-2.5">
            {avg != null && (
              <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed"
                style={{ bottom: `${(avg / max) * 100}%`, borderColor: "color-mix(in srgb, var(--dim) 70%, transparent)" }} />
            )}
            {yv.months.map((m) => {
              const isTop = top?.month === m.month;
              const isPartial = partial === m.month;
              return (
                <button key={m.month} onClick={() => onPickMonth(m.month)} title={`${MONTH_NAMES[m.month - 1]}: ${money(m.spent)}`}
                  aria-label={`Open ${MONTH_NAMES[m.month - 1]}, ${money(m.spent)} spent`}
                  className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                  <span className="relative w-full max-w-[40px] rounded-t-[5px] lg:rounded-t-[6px]"
                    style={{
                      height: `${(m.spent / max) * 100}%`,
                      minHeight: m.spent > 0 ? 3 : 0,
                      background: isTop ? "var(--accent)" : isPartial
                        ? "color-mix(in srgb, var(--accent) 18%, var(--surface))"
                        : "color-mix(in srgb, var(--accent) 45%, var(--surface))",
                    }}>
                    {isTop && (
                      <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[10px] font-extrabold tabular-nums lg:text-[11px]" style={{ color: C.under }}>
                        {compact(m.spent)}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-1.5 lg:gap-2.5">
            {yv.months.map((m) => {
              const strong = top?.month === m.month || partial === m.month;
              return (
                <span key={m.month} className={`flex-1 text-center text-[11px] lg:text-[13px] ${strong ? "font-extrabold text-ink" : "text-dim"}`}>
                  <span className="lg:hidden">{MONTH_SHORT[m.month - 1][0]}</span>
                  <span className="hidden lg:inline">{MONTH_SHORT[m.month - 1]}</span>
                </span>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-dim lg:mt-6 lg:text-[13px]">
            {avg != null && (
              <span className="flex items-center gap-1.5"><span className="w-4 border-t border-dashed" style={{ borderColor: "var(--dim)" }} />
                <span className="lg:hidden">Average</span><span className="hidden lg:inline">Monthly average</span></span>
            )}
            {partial && (
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: "color-mix(in srgb, var(--accent) 18%, var(--surface))" }} />
                <span className="lg:hidden">{MONTH_SHORT[partial - 1]} so far</span><span className="hidden lg:inline">{MONTH_NAMES[partial - 1]} so far</span></span>
            )}
            <span className="hidden lg:inline">Select a month to open it</span>
          </div>
        </>
      )}
    </section>
  );
}

/* ---------- Savings goals (Savings/investment categories) ---------- */

function Goals({ yv, byId }: { yv: V2Year; byId: ById }) {
  const rows = yv.categories
    .filter((c) => byId.get(c.category_id)?.is_investment)
    .map((c) => ({ c: byId.get(c.category_id)!, saved: c.spent, target: c.annual ?? c.allocated }))
    .filter((r) => r.saved > 0 || r.target > 0)
    .sort((a, b) => b.target - a.target);
  if (rows.length === 0) return null;
  return (
    <section aria-label="Savings goals" className={`${CARD} flex w-full min-w-0 flex-col`}>
      <h2 className={H2}>Savings goals</h2>
      <div className="mt-3 lg:mt-5">
        {rows.map((r, i) => {
          const beaten = r.target > 0 && r.saved >= r.target;
          return (
            <div key={r.c.id} className="py-3 lg:py-[14px]" style={i ? { borderTop: `1px solid ${C.divider}` } : undefined}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[14px] font-bold lg:text-[15px]">{r.c.name}</span>
                <span className="shrink-0 text-[12.5px] font-bold tabular-nums lg:text-[13px]" style={{ color: beaten ? C.violetText : "var(--dim)" }}>
                  {r.target <= 0 ? "No target" : beaten ? (r.saved > r.target ? `Beaten by ${money(r.saved - r.target)}` : "Done") : `${money(r.target - r.saved)} to go`}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: C.violetSoft }}>
                <div className="h-full rounded-full" style={{ width: `${r.target > 0 ? Math.min(r.saved / r.target, 1) * 100 : 100}%`, background: C.violet }} />
              </div>
              <p className="mt-2 text-[12.5px] tabular-nums text-dim lg:text-[13px]">
                {money(r.saved)}{r.target > 0 && ` of ${money(r.target)}`}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Annual budgets ---------- */

type Filter = "over" | "ok" | "all";

function AnnualBudgets({ yv, byId }: { yv: V2Year; byId: ById }) {
  const pools = yv.categories
    .filter((c) => (c.annual ?? 0) > 0 && byId.has(c.category_id) && !byId.get(c.category_id)!.is_investment)
    .sort((a, b) => b.spent / b.annual! - a.spent / a.annual!);
  const over = pools.filter((c) => (c.over ?? 0) > 0);
  const ok = pools.filter((c) => !c.over);
  const [picked, setFilter] = useState<Filter | null>(null);
  if (pools.length === 0) return null;
  const filter: Filter = picked ?? (over.length ? "over" : "all");
  const shown = filter === "over" ? over : filter === "ok" ? ok : pools;

  const elapsed = yearElapsed(yv.year);
  const note = elapsed >= 1 ? `${yv.year} is over.` : elapsed <= 0 ? `${yv.year} hasn't started yet.` : null;
  const tabs: [Filter, string, string, number][] = [
    ["over", "Over budget", "Over", over.length],
    ["ok", "On track", "On track", ok.length],
    ["all", "All", "All", pools.length],
  ];

  return (
    <section aria-label="Annual budgets" className={CARD}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className={H2}>Annual budgets</h2>
          <p className="mt-1 text-[13px] text-dim lg:text-[14px]">
            {note ?? <>
              <span className="lg:hidden">{Math.round(elapsed * 100)}% of the year has gone (the tick).</span>
              <span className="hidden lg:inline">{Math.round(elapsed * 100)}% of {yv.year} has gone. The tick on each bar marks that point.</span>
            </>}
          </p>
        </div>
        {/* Mobile: a segmented control. Web: pills, the picked one solid. */}
        <div role="tablist" className="grid grid-cols-3 rounded-[12px] bg-surface2 p-1 lg:flex lg:gap-2 lg:bg-transparent lg:p-0">
          {tabs.map(([key, long, short, n]) => {
            const active = filter === key;
            return (
              <button key={key} role="tab" aria-selected={active} onClick={() => setFilter(key)}
                className={`flex min-h-9 items-center justify-center gap-1 whitespace-nowrap rounded-[9px] px-3 text-[13px] font-bold lg:min-h-10 lg:rounded-full lg:px-4 lg:text-[14px] ${active ? "bg-surface text-ink shadow-sm lg:bg-ink lg:text-surface lg:shadow-none" : "text-dim lg:bg-surface2 lg:text-ink"}`}>
                <span className="lg:hidden">{short}</span><span className="hidden lg:inline">{long}</span>
                <span className="font-semibold opacity-70 tabular-nums">{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 lg:mt-4">
        {shown.length === 0 && (
          <p className="py-4 text-[13.5px] text-dim" style={{ borderTop: `1px solid ${C.divider}` }}>
            {filter === "over" ? "Nothing is over its annual budget." : "Nothing here."}
          </p>
        )}
        {shown.map((c) => <PoolRow key={c.category_id} c={c} cat={byId.get(c.category_id)!} elapsed={elapsed} />)}
      </div>
    </section>
  );
}

function PoolRow({ c, cat, elapsed }: { c: V2YearCategory; cat: BudgetCategory; elapsed: number }) {
  const annual = c.annual!;
  const used = c.spent / annual;
  const isOver = (c.over ?? 0) > 0;
  const usedPct = Math.round(used * 100);
  const tail = isOver ? `+${money(c.over!)}` : `${money(annual - c.spent)} left`;
  const bar = (
    <div className="relative mt-2 h-[5px] rounded-full lg:mt-2.5" style={{ background: C.track }}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(used, 1) * 100}%`, background: isOver ? C.overBar : "var(--accent)" }} />
      {elapsed > 0 && elapsed < 1 && (
        <div aria-hidden className="absolute -top-[5px] h-[15px] w-[2px] rounded-full bg-ink" style={{ left: `calc(${elapsed * 100}% - 1px)` }} />
      )}
    </div>
  );
  return (
    <div className="flex items-center gap-3 py-3 lg:gap-4 lg:py-[13px]" style={{ borderTop: `1px solid ${C.divider}` }}>
      <CategoryTile icon={cat.icon} color={cat.color} size={36} />
      {/* Mobile: name + amount over/left on one line, totals under the bar. */}
      <div className="min-w-0 flex-1 lg:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[14.5px] font-bold">{cat.name}</span>
          <span className="shrink-0 text-[14px] font-extrabold tabular-nums" style={{ color: isOver ? C.over : "var(--dim)" }}>{tail}</span>
        </div>
        {bar}
        <p className="mt-2 text-[12.5px] tabular-nums text-dim">{money(c.spent)} of {money(annual)} · {usedPct}%</p>
      </div>
      {/* Web: name and totals over the bar, over/left at the end. */}
      <div className="hidden min-w-0 flex-1 lg:block">
        <div className="flex items-baseline justify-between gap-3">
          <span className="truncate text-[15px] font-bold">{cat.name}</span>
          <span className="shrink-0 text-[13px] tabular-nums text-dim">{money(c.spent)} of {money(annual)}</span>
        </div>
        {bar}
      </div>
      <div className="hidden w-[150px] shrink-0 text-right lg:block">
        <p className="text-[15px] font-extrabold tabular-nums" style={{ color: isOver ? C.over : "var(--text)" }}>{tail}</p>
        <p className="text-[13px] tabular-nums text-dim">{usedPct}% used</p>
      </div>
    </div>
  );
}

/* ---------- Export ---------- */

function ExportYear({ yv, byId }: { yv: V2Year; byId: ById }) {
  const [open, setOpen] = useState(false);
  const cats = yv.categories.filter((c) => byId.has(c.category_id) && (c.spent > 0 || (c.annual ?? c.allocated) > 0));
  const spending = cats.filter((c) => !byId.get(c.category_id)!.is_investment).sort((a, b) => b.spent - a.spent);
  const savings = cats.filter((c) => byId.get(c.category_id)!.is_investment);
  const budgetOf = (c: V2YearCategory) => c.annual ?? c.allocated;
  const totalBudget = spending.reduce((a, c) => a + budgetOf(c), 0);
  const totalSpent = yv.totals.spent;
  const table: ExportTable = {
    header: ["Category", "Type", "Budget", "Spent", "Left"],
    rows: [...spending, ...savings].map((c) => {
      const cat = byId.get(c.category_id)!;
      return [cat.name, cat.is_investment ? "Savings" : "Spending", budgetOf(c), c.spent, budgetOf(c) - c.spent];
    }),
    footer: ["Total spending", "", totalBudget, totalSpent, totalBudget - totalSpent],
    moneyCols: [2, 3, 4],
  };
  const fileName = slug("budget", String(yv.year));
  const item = "block w-full px-4 py-2.5 text-left text-[13.5px] font-bold hover:bg-surface2";

  return (
    <div className="relative flex justify-center lg:justify-end">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[14px] font-bold">
        <Download size={15} /> Export year
      </button>
      {open && (
        <div className="absolute bottom-full z-10 mb-2 w-44 overflow-hidden rounded-[14px] border border-line bg-surface py-1 shadow-lg">
          <button className={item} onClick={() => { setOpen(false); void exportXlsx(table, fileName, String(yv.year)); }}>Excel (.xlsx)</button>
          <button className={item} onClick={() => { setOpen(false); exportCsv(table, fileName); }}>CSV</button>
        </div>
      )}
    </div>
  );
}

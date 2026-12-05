import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useV2Categories, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { exportCsv, exportXlsx, slug, type ExportTable } from "../../lib/export";
import { money, MONTH_NAMES, MONTH_SHORT } from "../../lib/format";
import { colorHex } from "../../lib/v2/colors";
import { BudgetVsSpentChart } from "../../components/charts";
import { Card } from "../../components/ui";
import CategoryTile from "../../components/v2/CategoryTile";

type Period = "month" | "year";

/** v2 Analytics: budget vs spent by month, and where the money went by category, for the
 *  selected month or the whole year. Savings/investment categories are shown apart. */
export default function AnalyticsV2() {
  const { year, month } = useApp();
  const { data: yv } = useV2Year(year);
  const { data: categories = [] } = useV2Categories(true);
  const [period, setPeriod] = useState<Period>("month");

  const rows = useMemo(() => {
    if (!yv) return [];
    const byId = new Map(categories.map((c) => [c.id, c]));
    return yv.categories
      .filter((s) => byId.has(s.category_id))
      .map((s) => {
        const c = byId.get(s.category_id)!;
        const budget = period === "month" ? s.budget_by_month[month - 1] : s.annual ?? s.allocated;
        const spent = period === "month" ? s.spent_by_month[month - 1] : s.spent;
        return { c, budget, spent };
      })
      .filter((r) => r.budget > 0 || r.spent > 0)
      .sort((a, b) => b.spent - a.spent);
  }, [yv, categories, period, month]);

  if (!yv) return null;
  const spending = rows.filter((r) => !r.c.is_investment);
  const savings = rows.filter((r) => r.c.is_investment);
  const months = period === "month" ? [yv.months[month - 1]] : yv.months;
  const kpi = {
    spent: months.reduce((a, m) => a + m.spent, 0),
    budget: spending.reduce((a, r) => a + r.budget, 0),
    income: months.reduce((a, m) => a + m.income, 0),
    invested: months.reduce((a, m) => a + m.invested, 0),
  };
  const maxSpent = Math.max(...spending.map((r) => Math.max(r.spent, r.budget)), 1);
  const label = period === "month" ? `${MONTH_NAMES[month - 1]} ${year}` : String(year);

  const table: ExportTable = {
    header: ["Category", "Type", "Budget", "Spent", "Left"],
    rows: rows.map((r) => [r.c.name, r.c.is_investment ? "Savings" : "Spending", r.budget, r.spent, r.budget - r.spent]),
    footer: ["Total spending", "", kpi.budget, kpi.spent, kpi.budget - kpi.spent],
    moneyCols: [2, 3, 4],
  };
  const fileName = slug("budget", label);

  const seg = (value: Period, text: string) => (
    <button onClick={() => setPeriod(value)} className="flex-1 rounded-[var(--radiusXs)] px-4 py-1.5 text-[13px] font-bold"
      style={period === value ? { background: "var(--surface)", color: "var(--ink)", boxShadow: "0 1px 3px rgba(0,0,0,.12)" } : { color: "var(--dim)" }}>
      {text}
    </button>
  );

  return (
    <div className="space-y-4 pb-6">
      <div className="hidden lg:block"><h1 className="text-[26px] font-extrabold tracking-tight">Analytics</h1></div>
      <div className="flex rounded-[var(--radiusSm)] bg-surface2 p-1 sm:w-64">{seg("month", MONTH_NAMES[month - 1])}{seg("year", "Whole year")}</div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[["Spent", kpi.spent], ["Budget", kpi.budget], ["Income", kpi.income], ["Invested", kpi.invested]].map(([l, v]) => (
          <div key={l as string} className="rounded-[var(--radiusSm)] border border-line bg-surface p-3.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{l}</p>
            <p className="num mt-1 text-[18px] font-extrabold">{money(v as number)}</p>
          </div>
        ))}
      </div>

      {period === "year" && (
        <Card title="Spent vs budget by month">
          <BudgetVsSpentChart data={yv.months.map((m) => ({ month: MONTH_SHORT[m.month - 1], spent: m.spent, budget: m.budget }))} />
          <div className="mt-2 flex gap-4 text-[11.5px] font-semibold text-dim">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--accent)" }} />Spent</span>
            <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--dim)" }} />Budget</span>
          </div>
        </Card>
      )}

      <Card title={`Where it went · ${label}`}>
        {spending.length === 0 && <p className="text-[13px] font-medium text-dim">No spending yet.</p>}
        <div className="space-y-3.5">
          {spending.map((r) => (
            <div key={r.c.id} className="flex items-center gap-3" title={`${r.c.name}: ${money(r.spent)} of ${money(r.budget)}`}>
              <CategoryTile icon={r.c.icon} color={r.c.color} size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13.5px] font-bold">{r.c.name}</span>
                  <span className="num shrink-0 text-[12.5px] font-bold">
                    {money(r.spent)} <span className={r.spent > r.budget ? "text-neg" : "text-dim"}>/ {r.budget ? money(r.budget) : "unplanned"}</span>
                  </span>
                </div>
                {/* Spent bar in the category's colour; the tick marks its budget. */}
                <div className="relative mt-1.5 h-2 rounded-full bg-surface2">
                  <div className="h-full rounded-full" style={{ width: `${(r.spent / maxSpent) * 100}%`, background: colorHex(r.c.color) }} />
                  {r.budget > 0 && <div className="absolute -top-0.5 h-3 w-0.5 rounded-full bg-ink" style={{ left: `calc(${(r.budget / maxSpent) * 100}% - 1px)` }} />}
                </div>
              </div>
            </div>
          ))}
        </div>
        {savings.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wide text-faint">Saved & invested</p>
            {savings.map((r) => (
              <div key={r.c.id} className="mt-2 flex items-center gap-3">
                <CategoryTile icon={r.c.icon} color={r.c.color} size={28} />
                <span className="flex-1 text-[13px] font-bold">{r.c.name}</span>
                <span className="num text-[12.5px] font-bold">{money(r.spent)} <span className="text-dim">/ {money(r.budget)}</span></span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="flex gap-2">
        <button onClick={() => exportCsv(table, fileName)} className="pill-muted flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-bold"><Download size={14} /> CSV</button>
        <button onClick={() => exportXlsx(table, fileName, label)} className="pill-muted flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-bold"><Download size={14} /> Excel</button>
      </div>
    </div>
  );
}

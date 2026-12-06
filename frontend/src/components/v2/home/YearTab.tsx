import { Download } from "lucide-react";
import { exportCsv, exportXlsx, slug, type ExportTable } from "../../../lib/export";
import { money, MONTH_SHORT } from "../../../lib/format";
import { colorHex } from "../../../lib/v2/colors";
import type { BudgetCategory, V2Year } from "../../../types/api";
import { Card } from "../../ui";
import CategoryTile from "../CategoryTile";
import { IncomeSpendChart, Legend, TrendsChart, type TrendSeries } from "./charts";

const TOP = 5; // categories named in the trends chart; the rest are "Other"

/** Share of `year` gone by today: 0 for a future year, 1 for a past one. */
function yearElapsed(year: number): number {
  const now = new Date();
  if (year < now.getFullYear()) return 1;
  if (year > now.getFullYear()) return 0;
  const start = new Date(year, 0, 1).getTime();
  return (now.getTime() - start) / (new Date(year + 1, 0, 1).getTime() - start);
}

/** Home's Year tab: where the year is going. Savings/investment categories stay apart. */
export default function YearTab({ yv, byId, onPickMonth }: { yv: V2Year; byId: Map<number, BudgetCategory>; onPickMonth: (m: number) => void }) {
  const year = yv.year;
  const cats = yv.categories.filter((c) => byId.has(c.category_id));
  const spending = cats.filter((c) => !byId.get(c.category_id)!.is_investment);
  const savings = cats.filter((c) => byId.get(c.category_id)!.is_investment && (c.spent > 0 || c.allocated > 0 || (c.annual ?? 0) > 0));

  const totals = {
    spent: yv.months.reduce((a, m) => a + m.spent, 0),
    income: yv.months.reduce((a, m) => a + m.income, 0),
    invested: yv.months.reduce((a, m) => a + m.invested, 0),
  };
  const rate = totals.income > 0 ? Math.round(((totals.income - totals.spent) / totals.income) * 100) : null;

  // F. Trends: top categories by year spend, stacked per month.
  const ranked = [...spending].sort((a, b) => b.spent - a.spent).filter((c) => c.spent > 0);
  const top = ranked.slice(0, TOP);
  const series: TrendSeries[] = top.map((c) => {
    const cat = byId.get(c.category_id)!;
    return { key: `c${c.category_id}`, name: cat.name, color: colorHex(cat.color) };
  });
  if (ranked.length > TOP) series.push({ key: "other", name: "Other", color: "var(--faint)" });
  const trend = yv.months.map((m, i) => {
    const row: Record<string, number | string> = { label: MONTH_SHORT[m.month - 1] };
    top.forEach((c) => (row[`c${c.category_id}`] = c.spent_by_month[i]));
    if (ranked.length > TOP) row.other = ranked.slice(TOP).reduce((a, c) => a + c.spent_by_month[i], 0);
    return row;
  });

  // G. Income vs spend with savings rate.
  const flow = yv.months.map((m) => ({
    label: MONTH_SHORT[m.month - 1],
    income: m.income,
    spent: m.spent,
    invested: m.invested,
    rate: m.income > 0 ? Math.round(((m.income - m.spent) / m.income) * 100) : null,
  }));

  // I. Annual pools: share used vs share of the year gone.
  const elapsed = yearElapsed(year);
  const pools = cats.filter((c) => (c.annual ?? 0) > 0);

  const maxBar = Math.max(...spending.map((c) => Math.max(c.spent, c.annual ?? c.allocated)), 1);
  const rows = [...spending].filter((c) => c.spent > 0 || (c.annual ?? c.allocated) > 0).sort((a, b) => b.spent - a.spent);

  const table: ExportTable = {
    header: ["Category", "Type", "Budget", "Spent", "Left"],
    rows: [...rows, ...savings].map((c) => {
      const cat = byId.get(c.category_id)!;
      const budget = c.annual ?? c.allocated;
      return [cat.name, cat.is_investment ? "Savings" : "Spending", budget, c.spent, budget - c.spent];
    }),
    footer: ["Total spending", "", rows.reduce((a, c) => a + (c.annual ?? c.allocated), 0), totals.spent, rows.reduce((a, c) => a + (c.annual ?? c.allocated), 0) - totals.spent],
    moneyCols: [2, 3, 4],
  };
  const fileName = slug("budget", String(year));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[["Spent", money(totals.spent)], ["Income", money(totals.income)], ["Invested", money(totals.invested)], ["Savings rate", rate == null ? "–" : `${rate}%`]].map(([l, v]) => (
          <div key={l} className="rounded-[var(--radiusSm)] border border-line bg-surface p-3.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{l}</p>
            <p className="num mt-1 text-[18px] font-extrabold">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Spending by month">
          {ranked.length === 0 ? <p className="text-[13px] font-medium text-dim">No spending yet.</p> : (
            <>
              <TrendsChart data={trend} series={series} onPick={onPickMonth} />
              <Legend items={series.map((s) => ({ name: s.name, color: s.color }))} />
              <p className="mt-1.5 text-[11.5px] font-medium text-faint">Tap a month to open it.</p>
            </>
          )}
        </Card>
        <Card title="Income vs spending">
          <IncomeSpendChart data={flow} />
          <Legend items={[
            { name: "Income", color: "color-mix(in srgb, var(--pos) 35%, transparent)" },
            { name: "Spent", color: "var(--accent)" },
            { name: "Invested", color: "var(--violet)" },
            { name: "Savings rate", color: "var(--warn)", dashed: true },
          ]} />
        </Card>
      </div>

      {pools.length > 0 && (
        <Card title="Annual budgets">
          <div className="space-y-3.5">
            {pools.map((c) => {
              const cat = byId.get(c.category_id)!;
              const used = c.spent / c.annual!;
              const ahead = used - elapsed >= 0.15;
              return (
                <div key={c.category_id} className="flex items-center gap-3">
                  <CategoryTile icon={cat.icon} color={cat.color} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13.5px] font-bold">{cat.name}</span>
                      <span className="num shrink-0 text-[12.5px] font-bold">
                        <span style={{ color: used > 1 ? "var(--neg)" : ahead ? "var(--warn)" : undefined }}>{Math.round(used * 100)}% used</span>
                        <span className="text-dim"> · {money(c.spent)} of {money(c.annual!)}</span>
                      </span>
                    </div>
                    {/* Bar = share of the pool used; the tick = share of the year gone. */}
                    <div className="relative mt-1.5 h-2 rounded-full bg-surface2">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(used, 1) * 100}%`, background: used > 1 ? "var(--neg)" : ahead ? "var(--warn)" : colorHex(cat.color) }} />
                      <div className="absolute -top-0.5 h-3 w-0.5 rounded-full bg-ink" style={{ left: `calc(${elapsed * 100}% - 1px)` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[11.5px] font-medium text-faint">The tick marks how much of {year} has gone.</p>
        </Card>
      )}

      <Card title={`Where ${year} went`}>
        {rows.length === 0 && <p className="text-[13px] font-medium text-dim">No spending yet.</p>}
        <div className="space-y-3.5">
          {rows.map((c) => {
            const cat = byId.get(c.category_id)!;
            const budget = c.annual ?? c.allocated;
            return (
              <div key={c.category_id} className="flex items-center gap-3" title={`${cat.name}: ${money(c.spent)} of ${money(budget)}`}>
                <CategoryTile icon={cat.icon} color={cat.color} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13.5px] font-bold">{cat.name}</span>
                    <span className="num shrink-0 text-[12.5px] font-bold">
                      {money(c.spent)} <span className={c.spent > budget ? "text-neg" : "text-dim"}>/ {budget ? money(budget) : "unplanned"}</span>
                    </span>
                  </div>
                  <div className="relative mt-1.5 h-2 rounded-full bg-surface2">
                    <div className="h-full rounded-full" style={{ width: `${(c.spent / maxBar) * 100}%`, background: colorHex(cat.color) }} />
                    {budget > 0 && <div className="absolute -top-0.5 h-3 w-0.5 rounded-full bg-ink" style={{ left: `calc(${(budget / maxBar) * 100}% - 1px)` }} />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {savings.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-2.5 text-[12px] font-extrabold uppercase tracking-wide text-faint">Saved & invested</p>
            {savings.map((c) => {
              const cat = byId.get(c.category_id)!;
              return (
                <div key={c.category_id} className="mt-2 flex items-center gap-3">
                  <CategoryTile icon={cat.icon} color={cat.color} size={28} />
                  <span className="flex-1 text-[13px] font-bold">{cat.name}</span>
                  <span className="num text-[12.5px] font-bold">{money(c.spent)} <span className="text-dim">/ {money(c.annual ?? c.allocated)}</span></span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="flex gap-2">
        <button onClick={() => exportCsv(table, fileName)} className="pill-muted flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-bold"><Download size={14} /> CSV</button>
        <button onClick={() => exportXlsx(table, fileName, String(year))} className="pill-muted flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-bold"><Download size={14} /> Excel</button>
      </div>
    </div>
  );
}

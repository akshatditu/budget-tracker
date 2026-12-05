import { Link } from "react-router-dom";
import { CalendarPlus, ChevronRight } from "lucide-react";
import { useV2Categories, useV2Month, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import { ProgressBar } from "../../components/ui";
import CategoryTile from "../../components/v2/CategoryTile";

/** v2 Home: the selected month at a glance (income, budget, spent, left to budget) and
 *  each budgeted category's progress. */
export default function V2Home() {
  const { year, month } = useApp();
  const { data: yv } = useV2Year(year);
  const { data: mv } = useV2Month(year, month);
  const { data: categories = [] } = useV2Categories(true);
  if (!yv || !mv) return null;

  const ym = yv.months[month - 1];
  const name = MONTH_NAMES[month - 1];
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rows = mv.rows.filter((r) => (r.amount != null || r.spent > 0) && byId.has(r.category_id));
  const leftToBudget = ym.income - ym.budget - rows.filter((r) => byId.get(r.category_id)!.is_investment).reduce((a, r) => a + (r.amount ?? 0), 0);

  if (!mv.created) {
    return (
      <div className="rounded-[var(--radius)] border border-line bg-surface p-6 text-center">
        <CalendarPlus size={30} className="mx-auto text-faint" />
        <p className="mt-2 text-[17px] font-extrabold">{name} isn't planned yet</p>
        <p className="mx-auto mt-1 max-w-xs text-[13px] font-medium text-dim">Copy last month's budget or start fresh. Logging opens once it's created.</p>
        <Link to={`/dashboard/budget/${month}`} className="mt-4 inline-flex rounded-[var(--radiusSm)] px-4 py-2 text-[13px] font-bold text-white" style={{ background: "var(--accent)" }}>
          Plan {name}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      <div className="rounded-[var(--radius)] border border-line bg-surface p-4">
        <p className="text-[12px] font-bold uppercase tracking-wide text-faint">{name} spent</p>
        <p className="num mt-1 text-[28px] font-extrabold">{money(ym.spent)} <span className="text-[15px] text-dim">of {money(ym.budget)}</span></p>
        <div className="mt-2.5"><ProgressBar value={ym.spent} max={ym.budget} /></div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[["Income", ym.income], ["Invested", ym.invested], ["Left to budget", leftToBudget]].map(([label, v]) => (
            <div key={label as string} className="rounded-[var(--radiusXs)] bg-surface2 px-1 py-2">
              <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{label}</p>
              <p className={`num text-[14px] font-extrabold ${(v as number) < 0 ? "text-neg" : ""}`}>{money(v as number)}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radiusSm)] border border-line bg-surface">
        {rows.map((r) => {
          const c = byId.get(r.category_id)!;
          const budget = r.amount ?? 0;
          const over = r.spent > budget;
          return (
            <Link key={r.category_id} to={`/dashboard/budget/${month}`} className="flex items-center gap-3 px-3.5 py-3 hover:bg-surface2">
              <CategoryTile icon={c.icon} color={c.color} size={36} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[14px] font-bold">{c.name}</p>
                  <p className={`num shrink-0 text-[12.5px] font-bold ${over ? "text-neg" : "text-dim"}`}>
                    {r.amount == null ? "Unplanned" : over ? `${money(r.spent - budget)} over` : `${money(budget - r.spent)} left`}
                  </p>
                </div>
                <div className="mt-1.5"><ProgressBar value={r.spent} max={budget} color={c.is_investment ? "var(--accent2)" : undefined} /></div>
              </div>
            </Link>
          );
        })}
      </div>
      <Link to="/dashboard/budget" className="flex items-center justify-center gap-1 text-[13px] font-bold text-dim">Full {year} budget <ChevronRight size={14} /></Link>
    </div>
  );
}

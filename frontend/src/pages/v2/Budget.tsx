import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useV2BudgetMutations, useV2Categories, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import { Card, EditableNumber, ProgressBar } from "../../components/ui";
import CategoryTile from "../../components/v2/CategoryTile";

/** v2 year view: the 12 months (created or still to plan) and Yearly categories' pools. */
export default function Budget() {
  const { year } = useApp();
  const { data: yv } = useV2Year(year);
  const { data: categories = [] } = useV2Categories();
  const { setAnnual } = useV2BudgetMutations(year);
  if (!yv) return null;

  const now = new Date();
  const current = now.getFullYear() === year ? now.getMonth() + 1 : null;
  const yearly = categories.filter((c) => c.mode === "yearly");
  const stats = new Map(yv.categories.map((c) => [c.category_id, c]));

  return (
    <div className="space-y-5 pb-6">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">{year} Budget</h1>
        <p className="text-sm text-muted">Plan each month, and set yearly amounts for categories that vary.</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {yv.months.map((m) => (
          <Link
            key={m.month}
            to={`/dashboard/budget/${m.month}`}
            className="rounded-[var(--radiusSm)] border bg-surface p-3.5 transition hover:border-[var(--accent)]"
            style={{ borderColor: m.month === current ? "var(--accent)" : "var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-extrabold">{MONTH_NAMES[m.month - 1]}</span>
              <ChevronRight size={15} className="text-faint" />
            </div>
            {m.created ? (
              <>
                <p className="num mt-1.5 text-[13px] font-bold">
                  {money(m.spent)} <span className="font-semibold text-dim">/ {money(m.budget)}</span>
                </p>
                <div className="mt-2"><ProgressBar value={m.spent} max={m.budget} /></div>
              </>
            ) : (
              <span className="pill-muted mt-2 inline-block rounded-full px-2.5 py-0.5 text-[11.5px] font-bold">Plan</span>
            )}
          </Link>
        ))}
      </div>

      {yearly.length > 0 && (
        <Card title="Yearly categories">
          <div className="space-y-4">
            {yearly.map((c) => {
              const s = stats.get(c.id);
              return (
                <div key={c.id} className="flex items-center gap-3">
                  <CategoryTile icon={c.icon} color={c.color} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold">{c.name}</p>
                    <p className="text-[11.5px] font-medium text-dim">
                      {s?.annual == null ? "Set the amount for the year" : (
                        <>
                          {money(s.spent)} spent ·{" "}
                          <span className={s.pool! < 0 ? "font-bold text-neg" : ""}>
                            {s.pool! < 0 ? `${money(-s.pool!)} over` : `${money(s.pool)} left to plan`}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="w-[110px] rounded-[var(--radiusXs)] border border-line px-2 py-1" style={{ background: "var(--bg)" }}>
                    <EditableNumber value={s?.annual ?? 0} onCommit={(v) => setAnnual.mutate({ categoryId: c.id, amount: v || null })} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}

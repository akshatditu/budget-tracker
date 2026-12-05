import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, Plus, X } from "lucide-react";
import { useV2BudgetMutations, useV2Categories, useV2Year } from "../../api/hooks";
import { errorDetail } from "../../lib/api";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import type { BudgetCategory, V2Year } from "../../types/api";
import { Button, Card, EditableNumber, ProgressBar, Sheet } from "../../components/ui";
import CategoryTile from "../../components/v2/CategoryTile";

type Tab = "monthly" | "annual";

/** v2 budget: a Monthly tab (the 12 months) and an Annual tab (the year's plan). */
export default function Budget() {
  const { year } = useApp();
  const { data: yv } = useV2Year(year);
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "annual" ? "annual" : "monthly";
  if (!yv) return null;

  const seg = (value: Tab, label: string) => (
    <button
      onClick={() => setParams(value === "annual" ? { tab: "annual" } : {}, { replace: true })}
      className="flex-1 rounded-[var(--radiusXs)] px-4 py-1.5 text-[13px] font-bold"
      style={tab === value ? { background: "var(--surface)", color: "var(--ink)", boxShadow: "0 1px 3px rgba(0,0,0,.12)" } : { color: "var(--dim)" }}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-5 pb-6">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">{year} Budget</h1>
        <p className="text-sm text-muted">Plan the year, then set each month's budget.</p>
      </div>
      <div className="flex rounded-[var(--radiusSm)] bg-surface2 p-1 sm:w-64">
        {seg("monthly", "Monthly")}
        {seg("annual", "Annual")}
      </div>
      {tab === "monthly" ? <Months yv={yv} year={year} /> : <Annual yv={yv} year={year} />}
    </div>
  );
}

function Months({ yv, year }: { yv: V2Year; year: number }) {
  const now = new Date();
  const current = now.getFullYear() === year ? now.getMonth() + 1 : null;
  return (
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
  );
}

/** The year's plan: categories the user picked, each with an annual amount that its
 *  months draw from. Not every category has to be in it. */
function Annual({ yv, year }: { yv: V2Year; year: number }) {
  const { data: categories = [] } = useV2Categories();
  const { setAnnual } = useV2BudgetMutations(year);
  const [picking, setPicking] = useState(false);

  const byId = new Map(categories.map((c) => [c.id, c]));
  const planned = yv.categories.filter((s) => s.annual != null && byId.has(s.category_id));
  const plannedIds = new Set(planned.map((s) => s.category_id));
  const available = categories.filter((c) => !plannedIds.has(c.id));
  const total = planned.reduce((t, s) => t + (s.annual ?? 0), 0);
  const spent = planned.reduce((t, s) => t + s.spent, 0);

  return (
    <div className="space-y-4">
      {planned.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {[["Annual budget", total], ["Spent so far", spent]].map(([l, v]) => (
            <div key={l as string} className="rounded-[var(--radiusSm)] border border-line bg-surface p-3.5">
              <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{l}</p>
              <p className="num mt-1 text-[18px] font-extrabold">{money(v as number)}</p>
            </div>
          ))}
        </div>
      )}

      <Card
        title={`${year} annual budget`}
        action={available.length > 0 && (
          <button onClick={() => setPicking(true)} className="flex items-center gap-1 text-[13px] font-bold text-[var(--accent2)]">
            <Plus size={15} /> Add categories
          </button>
        )}
      >
        {planned.length === 0 ? (
          <div className="py-2 text-center">
            <p className="text-[13.5px] font-medium text-dim">
              Pick the categories you want to plan for the whole year. Each month can then take a part of their amount.
            </p>
            <Button className="mt-3" onClick={() => setPicking(true)}>Add categories</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {planned.map((s) => {
              const c = byId.get(s.category_id)!;
              return (
                <div key={c.id} className="flex items-center gap-3">
                  <CategoryTile icon={c.icon} color={c.color} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold">{c.name}</p>
                    <p className="text-[11.5px] font-medium text-dim">
                      {!s.annual ? (
                        s.allocated > 0 ? `Set the amount · ${money(s.allocated)} already in months` : "Set the amount for the year"
                      ) : (
                        <>
                          {money(s.spent)} spent ·{" "}
                          <span className={s.pool! < 0 ? "font-bold text-neg" : ""}>
                            {s.pool! < 0 ? `${money(-s.pool!)} over` : `${money(s.pool)} left to plan`}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="min-w-[110px] max-w-[160px] shrink-0 rounded-[var(--radiusXs)] border border-line px-2 py-1" style={{ background: "var(--bg)" }}>
                    <EditableNumber className="whitespace-nowrap" value={s.annual ?? 0} onCommit={(v) => setAnnual.mutate({ categoryId: c.id, amount: v })} />
                  </div>
                  <button
                    aria-label={`Remove ${c.name} from the annual budget`}
                    onClick={() => setAnnual.mutate({ categoryId: c.id, amount: null })}
                    className="grid h-7 w-7 place-items-center rounded-full text-faint hover:bg-surface2 hover:text-ink"
                  >
                    <X size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {picking && <PickCategories year={year} categories={available} onClose={() => setPicking(false)} />}
    </div>
  );
}

function PickCategories({ year, categories, onClose }: { year: number; categories: BudgetCategory[]; onClose: () => void }) {
  const { addToAnnual } = useV2BudgetMutations(year);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const all = picked.size === categories.length;

  return (
    <Sheet open onClose={onClose} title="Add to annual budget">
      <div className="mt-2 flex items-center justify-between">
        <p className="text-[12.5px] font-medium text-dim">Tick the ones to plan for the year.</p>
        <button
          className="text-[12.5px] font-bold text-[var(--accent2)]"
          onClick={() => setPicked(all ? new Set() : new Set(categories.map((c) => c.id)))}
        >
          {all ? "Clear" : "Select all"}
        </button>
      </div>
      <div className="mt-2 space-y-0.5">
        {categories.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-[var(--radiusSm)] px-1.5 py-1.5 hover:bg-surface2">
            <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
            <CategoryTile icon={c.icon} color={c.color} size={34} />
            <span className="flex-1 text-[13.5px] font-bold">{c.name}</span>
            {c.is_investment && <span className="text-[11.5px] font-semibold text-faint">Savings</span>}
          </label>
        ))}
      </div>
      {addToAnnual.error && <p className="mt-2 text-[12.5px] font-semibold text-neg">{errorDetail(addToAnnual.error)}</p>}
      <Button
        className="mt-4 w-full justify-center"
        disabled={picked.size === 0 || addToAnnual.isPending}
        onClick={() => addToAnnual.mutate([...picked], { onSuccess: onClose })}
      >
        {addToAnnual.isPending ? "Adding…" : picked.size ? `Add ${picked.size}` : "Add"}
      </Button>
    </Sheet>
  );
}

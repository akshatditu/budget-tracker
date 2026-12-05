import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, Plus } from "lucide-react";
import { useV2BudgetMutations, useV2Categories, useV2Year } from "../../api/hooks";
import { errorDetail } from "../../lib/api";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import type { BudgetCategory, V2Year, V2YearMonth } from "../../types/api";
import { Button, Card, ProgressBar, Sheet } from "../../components/ui";
import AmountSheet from "../../components/v2/AmountSheet";
import BudgetCard from "../../components/v2/BudgetCard";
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
  const { data: categories = [] } = useV2Categories();
  const now = new Date();
  const current = now.getFullYear() === year ? now.getMonth() + 1 : null;
  const savingIds = new Set(categories.filter((c) => c.is_investment).map((c) => c.id));
  const savingsPlan = (m: number) =>
    yv.categories.filter((c) => savingIds.has(c.category_id)).reduce((t, c) => t + (c.budget_by_month[m - 1] ?? 0), 0);
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {yv.months.map((m) => (
        <MonthCard key={m.month} m={m} current={m.month === current} savingsPlan={savingsPlan(m.month)} hasSavings={savingIds.size > 0} />
      ))}
    </div>
  );
}

/** One month on the Monthly tab: spent vs budget, then income, saved and left over. */
function MonthCard({ m, current, savingsPlan, hasSavings }: { m: V2YearMonth; current: boolean; savingsPlan: number; hasSavings: boolean }) {
  const left = m.income - m.spent - m.invested;
  const remaining = m.budget - m.spent;
  const stats = [
    { label: "Income", value: money(m.income), sub: m.income > 0 ? null : "none logged", tone: "text-ink" },
    ...(hasSavings ? [{ label: "Saved", value: money(m.invested), sub: savingsPlan > 0 ? `of ${money(savingsPlan)}` : null, tone: "text-pos" }] : []),
    { label: left < 0 ? "Over income" : "Left over", value: money(Math.abs(left)), sub: null, tone: left < 0 ? "text-neg" : "text-ink" },
  ];
  return (
    <Link
      to={`/dashboard/budget/${m.month}`}
      className="flex flex-col rounded-[var(--radius)] border bg-surface p-4 transition hover:border-[var(--accent)]"
      style={{ borderColor: current ? "var(--accent)" : "var(--border)" }}
    >
      <div className="flex items-center gap-2">
        <span className="text-[16px] font-extrabold">{MONTH_NAMES[m.month - 1]}</span>
        {current && <span className="pill-accent rounded-full px-2 py-0.5 text-[11px] font-bold">This month</span>}
        <ChevronRight size={16} className="ml-auto text-faint" />
      </div>
      {m.created ? (
        <>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="num text-[20px] font-extrabold">
              {money(m.spent)} <span className="text-[13px] font-bold text-dim">of {money(m.budget)}</span>
            </p>
            <p className={`num shrink-0 text-[12.5px] font-bold ${remaining < 0 ? "text-neg" : "text-dim"}`}>
              {remaining < 0 ? `${money(-remaining)} over` : `${money(remaining)} left`}
            </p>
          </div>
          <div className="mt-2"><ProgressBar value={m.spent} max={m.budget} /></div>
          <div className={`mt-3.5 grid gap-2 ${stats.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
            {stats.map((x) => (
              <div key={x.label} className="min-w-0 rounded-[var(--radiusSm)] bg-surface2 px-2.5 py-2">
                <p className="truncate text-[10.5px] font-bold uppercase tracking-wide text-faint">{x.label}</p>
                <p className={`num mt-0.5 truncate text-[14px] font-extrabold ${x.tone}`}>{x.value}</p>
                {x.sub && <p className="num truncate text-[11px] font-semibold text-dim">{x.sub}</p>}
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-3 flex items-center gap-2">
          <p className="flex-1 text-[12.5px] font-medium text-dim">
            Not planned yet{m.income > 0 ? ` · ${money(m.income)} income` : ""}
          </p>
          <span className="pill-accent rounded-full px-3 py-1 text-[12px] font-bold">Plan month</span>
        </div>
      )}
    </Link>
  );
}

/** The year's plan: categories the user picked, each with an annual amount that its
 *  months draw from. Not every category has to be in it. */
function Annual({ yv, year }: { yv: V2Year; year: number }) {
  const { data: categories = [] } = useV2Categories();
  const { setAnnual } = useV2BudgetMutations(year);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  const byId = new Map(categories.map((c) => [c.id, c]));
  const planned = yv.categories.filter((s) => s.annual != null && byId.has(s.category_id));
  const plannedIds = new Set(planned.map((s) => s.category_id));
  const available = categories.filter((c) => !plannedIds.has(c.id));
  const total = planned.reduce((t, s) => t + (s.annual ?? 0), 0);
  const spent = planned.reduce((t, s) => t + s.spent, 0);
  const editCat = editing != null ? byId.get(editing) : undefined;
  const editStats = planned.find((s) => s.category_id === editing);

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
          <div className="grid gap-2.5 md:grid-cols-2">
            {planned.map((s) => {
              const c = byId.get(s.category_id)!;
              return (
                <BudgetCard
                  key={c.id}
                  category={c}
                  amount={s.annual ?? 0}
                  spent={s.spent}
                  left={s.pool ?? 0}
                  leftLabel="left to plan"
                  note={!s.annual ? (s.allocated > 0 ? `Set the amount · ${money(s.allocated)} already in months` : "Set the amount for the year") : null}
                  onEdit={() => setEditing(c.id)}
                  onRemove={() => setAnnual.mutate({ categoryId: c.id, amount: null })}
                />
              );
            })}
          </div>
        )}
      </Card>

      {editCat && editStats && (
        <AmountSheet
          category={editCat}
          title="Annual budget"
          initial={editStats.annual ?? 0}
          slider={false}
          hint={(a) => {
            // Months use their budget, or their spend where it went over.
            const used = (editStats.annual ?? 0) - (editStats.pool ?? 0);
            return used > 0 ? `${money(used)} is already used by months, so ${money(a - used)} is left to plan.` : "Months can then take a part of this amount.";
          }}
          onSave={(v) => v !== editStats.annual && setAnnual.mutate({ categoryId: editCat.id, amount: v })}
          onRemove={() => setAnnual.mutate({ categoryId: editCat.id, amount: null })}
          onClose={() => setEditing(null)}
        />
      )}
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

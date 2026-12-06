import { Link } from "react-router-dom";
import { AlertTriangle, CalendarPlus, CheckCircle2, ChevronRight, Info, Repeat, TrendingDown, TrendingUp } from "lucide-react";
import { useV2Insights } from "../../../api/hooks";
import { money, MONTH_NAMES } from "../../../lib/format";
import { colorHex } from "../../../lib/v2/colors";
import type { BudgetCategory as V2Category, V2Insight, V2Insights, V2Year } from "../../../types/api";
import { Card, ProgressBar } from "../../ui";
import CategoryTile from "../CategoryTile";
import { Legend, PaceChart } from "./charts";

const TONE = {
  bad: { icon: AlertTriangle, color: "var(--neg)" },
  warn: { icon: AlertTriangle, color: "var(--warn)" },
  info: { icon: Info, color: "var(--info)" },
  good: { icon: CheckCircle2, color: "var(--pos)" },
} as const;

/** One insight in plain words. */
function insightText(i: V2Insight, name: (id: number | null) => string): string {
  const amt = money(i.amount ?? 0);
  const pct = Math.round(i.pct ?? 0);
  switch (i.kind) {
    case "over_budget": return `${name(i.category_id)} is ${amt} over budget.`;
    case "heading_over": return `At this pace ${name(i.category_id)} ends about ${amt} over budget.`;
    case "above_usual": return `${name(i.category_id)} is ${pct}% above your usual by now (${amt} more).`;
    case "unplanned": return `${amt} went to ${i.count} unplanned ${i.count === 1 ? "category" : "categories"}.`;
    case "pool_over": return `${name(i.category_id)} is ${amt} over its annual budget.`;
    case "pool_burn": return `${name(i.category_id)} has used ${pct}% of its annual budget${i.months_left ? ` with ${i.months_left} ${i.months_left === 1 ? "month" : "months"} to go` : ""}.`;
    case "recurring_changed": return `${name(i.category_id)}: a recurring payment went from ${money(i.previous ?? 0)} to ${amt}.`;
    case "biggest": return `Biggest single spend: ${amt} on ${name(i.category_id)}.`;
    case "under_budget": return `Within budget in ${i.count} of ${i.of} categories.`;
    case "savings_up": return `You saved ${pct}% of income, up from ${Math.round(i.previous ?? 0)}% last month.`;
  }
}

/** "+12%" / "-8%" against a comparison, or null when there's nothing to compare with. */
const delta = (now: number, then: number | null) => (then == null || then <= 0 ? null : ((now - then) / then) * 100);

function DeltaStat({ label, now, then }: { label: string; now: number; then: number | null }) {
  const d = delta(now, then);
  return (
    <div className="rounded-[var(--radiusXs)] bg-surface2 px-3 py-2.5">
      <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{label}</p>
      {d == null ? (
        <p className="mt-0.5 text-[13px] font-bold text-dim">Not enough history</p>
      ) : (
        <p className="num mt-0.5 flex items-center gap-1 text-[16px] font-extrabold" style={{ color: d > 0 ? "var(--neg)" : "var(--pos)" }}>
          {d > 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
          {d > 0 ? "+" : ""}{Math.round(d)}%
          <span className="text-[12px] font-bold text-dim">({money(then ?? 0)})</span>
        </p>
      )}
    </div>
  );
}

/** Home's Month tab: the selected month at a glance, how it compares, and what's coming. */
export default function MonthTab({ year, month, yv, byId }: { year: number; month: number; yv: V2Year; byId: Map<number, V2Category> }) {
  const { data: ins } = useV2Insights(year, month);
  const prev = month > 1 ? month - 1 : null;
  const name = MONTH_NAMES[month - 1];
  if (!ins || ins.month !== month) return null;

  if (!ins.created) {
    return (
      <div className="space-y-4">
        <div className="rounded-[var(--radius)] border border-line bg-surface p-6 text-center">
          <CalendarPlus size={30} className="mx-auto text-faint" />
          <p className="mt-2 text-[17px] font-extrabold">{name} isn't planned yet</p>
          <p className="mx-auto mt-1 max-w-xs text-[13px] font-medium text-dim">Copy last month's budget or start fresh. Logging opens once it's created.</p>
          <Link to={`/dashboard/budget/${month}`} className="mt-4 inline-flex rounded-[var(--radiusSm)] px-4 py-2 text-[13px] font-bold text-white" style={{ background: "var(--accent)" }}>
            Plan {name}
          </Link>
        </div>
        {prev && yv.months[prev - 1].created && <Recap year={year} month={prev} byId={byId} />}
      </div>
    );
  }
  return <MonthBody ins={ins} yv={yv} byId={byId} />;
}

/** How an earlier month ended, shown under the plan card of a month not created yet. */
function Recap({ year, month, byId }: { year: number; month: number; byId: Map<number, V2Category> }) {
  const { data: ins } = useV2Insights(year, month);
  if (!ins) return null;
  const nm = (id: number | null) => (id != null ? byId.get(id)?.name : undefined) ?? "A category";
  return (
    <Card title={`How ${MONTH_NAMES[month - 1]} ended`}>
      <p className="num text-[20px] font-extrabold">{money(ins.spent)} <span className="text-[14px] text-dim">of {money(ins.budget)}</span></p>
      <InsightList items={ins.insights} name={nm} />
    </Card>
  );
}

function InsightList({ items, name }: { items: V2Insight[]; name: (id: number | null) => string }) {
  if (items.length === 0) return <p className="text-[13px] font-medium text-dim">Nothing stands out yet.</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((i, k) => {
        const t = TONE[i.tone];
        return (
          <li key={k} className="flex items-start gap-2.5 text-[13.5px] font-semibold">
            <t.icon size={16} className="mt-0.5 shrink-0" style={{ color: t.color }} />
            <span>{insightText(i, name)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function MonthBody({ ins, yv, byId }: { ins: V2Insights; yv: V2Year; byId: Map<number, V2Category> }) {
  const m = ins.month;
  const name = MONTH_NAMES[m - 1];
  const nm = (id: number | null) => (id != null ? byId.get(id)?.name : undefined) ?? "A category";
  const investBudget = yv.categories.filter((c) => byId.get(c.category_id)?.is_investment).reduce((a, c) => a + c.budget_by_month[m - 1], 0);
  const leftToBudget = ins.income - ins.budget - investBudget;
  const safe = ins.safe_to_spend;
  const saved = yv.categories
    .filter((c) => byId.get(c.category_id)?.is_investment && (c.spent_by_month[m - 1] > 0 || c.budget_by_month[m - 1] > 0))
    .map((c) => ({ c: byId.get(c.category_id)!, spent: c.spent_by_month[m - 1], budget: c.budget_by_month[m - 1] }));
  const maxBar = Math.max(...ins.categories.map((r) => Math.max(r.spent, r.budget ?? 0)), 1);
  const movers = ins.categories
    .map((r) => ({ r, base: r.average ?? r.last_month }))
    .filter((x) => x.base != null && Math.abs(x.r.spent - x.base) >= 1)
    .sort((a, b) => Math.abs(b.r.spent - b.base!) - Math.abs(a.r.spent - a.base!))
    .slice(0, 3);
  const upcoming = ins.upcoming.filter((u) => !u.is_investment);
  const daysLabel = ins.is_current ? `by day ${ins.day}` : "for the month";

  return (
    <div className="space-y-4">
      {/* A. Pulse + B. Safe to spend */}
      <div className="rounded-[var(--radius)] border border-line bg-surface p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-wide text-faint">{name} spent</p>
            <p className="num mt-1 text-[28px] font-extrabold">{money(ins.spent)} <span className="text-[15px] text-dim">of {money(ins.budget)}</span></p>
          </div>
          {safe && (
            <div className="w-full rounded-[var(--radiusSm)] px-3.5 py-2 sm:w-auto sm:text-right" style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)" }}>
              <p className="text-[10.5px] font-bold uppercase tracking-wide" style={{ color: "var(--accent)" }}>Safe to spend</p>
              <p className="num text-[20px] font-extrabold" style={{ color: safe.left < 0 ? "var(--neg)" : "var(--accent)" }}>
                {money(safe.per_day)}<span className="text-[12px] font-bold"> /day</span>
              </p>
              <p className="text-[11px] font-semibold text-dim">
                {safe.left < 0 ? `${money(-safe.left)} over plan` : `${money(safe.left)} for ${safe.days_left} ${safe.days_left === 1 ? "day" : "days"}`}
                {safe.upcoming > 0 && ` after ${money(safe.upcoming)} recurring`}
              </p>
            </div>
          )}
        </div>
        <div className="mt-2.5"><ProgressBar value={ins.spent} max={ins.budget} /></div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[["Income", ins.income], ["Invested", ins.invested], ["Left to budget", leftToBudget]].map(([label, v]) => (
            <div key={label as string} className="rounded-[var(--radiusXs)] bg-surface2 px-1 py-2">
              <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{label}</p>
              <p className={`num text-[14px] font-extrabold ${(v as number) < 0 ? "text-neg" : ""}`}>{money(v as number)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* J. Insights */}
      <Card title="What stands out">
        <InsightList items={ins.insights} name={nm} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* C. Pace */}
        <Card title="Spending pace">
          <PaceChart thisMonth={ins.pace.this_month} lastMonth={ins.pace.last_month} budget={ins.budget} daysInMonth={ins.days_in_month} />
          <Legend items={[
            { name: "This month", color: "var(--accent)" },
            { name: "Even pace to budget", color: "var(--dim)", dashed: true },
            ...(ins.pace.last_month ? [{ name: "Last month", color: "var(--faint)" }] : []),
          ]} />
        </Card>

        {/* D. Compared with */}
        <Card title={`Compared with usual, ${daysLabel}`}>
          <div className="grid grid-cols-2 gap-2">
            <DeltaStat label="vs last month" now={ins.spent} then={ins.compare.last_month} />
            <DeltaStat label={`vs ${ins.compare.average_months || 3}-month avg`} now={ins.spent} then={ins.compare.average} />
          </div>
          {movers.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-[11.5px] font-extrabold uppercase tracking-wide text-faint">Biggest changes</p>
              <div className="space-y-2">
                {movers.map(({ r, base }) => {
                  const c = byId.get(r.category_id);
                  const up = r.spent > base!;
                  return (
                    <div key={r.category_id} className="flex items-center gap-2.5">
                      {c && <CategoryTile icon={c.icon} color={c.color} size={26} />}
                      <span className="flex-1 truncate text-[13px] font-bold">{c?.name}</span>
                      <span className="num text-[12.5px] font-bold" style={{ color: up ? "var(--neg)" : "var(--pos)" }}>
                        {up ? "+" : "-"}{money(Math.abs(r.spent - base!))}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* E. Categories */}
      <Card title="Where it went">
        {ins.categories.length === 0 && <p className="text-[13px] font-medium text-dim">No spending yet.</p>}
        <div className="space-y-1">
          {ins.categories.map((r) => {
            const c = byId.get(r.category_id);
            if (!c) return null;
            const over = r.budget != null && r.spent > r.budget;
            return (
              <Link key={r.category_id} to={`/dashboard/activity?category=${r.category_id}`}
                className="-mx-2 flex items-center gap-3 rounded-[var(--radiusXs)] px-2 py-2 hover:bg-surface2">
                <CategoryTile icon={c.icon} color={c.color} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13.5px] font-bold">{c.name}</span>
                    <span className="num shrink-0 text-[12.5px] font-bold">
                      {money(r.spent)}{" "}
                      <span className={over ? "text-neg" : "text-dim"}>
                        {r.budget == null ? "· unplanned" : over ? `· ${money(r.spent - r.budget)} over` : `/ ${money(r.budget)}`}
                      </span>
                    </span>
                  </div>
                  {/* Spent bar in the category's colour; the tick marks its budget. */}
                  <div className="relative mt-1.5 h-2 rounded-full bg-surface2">
                    <div className="h-full rounded-full" style={{ width: `${(r.spent / maxBar) * 100}%`, background: over ? "var(--neg)" : colorHex(c.color) }} />
                    {r.budget != null && r.budget > 0 && <div className="absolute -top-0.5 h-3 w-0.5 rounded-full bg-ink" style={{ left: `calc(${(r.budget / maxBar) * 100}% - 1px)` }} />}
                  </div>
                </div>
                <ChevronRight size={15} className="shrink-0 text-faint" />
              </Link>
            );
          })}
        </div>
        {saved.length > 0 && (
          <div className="mt-4 border-t border-line pt-3.5">
            <p className="mb-2 text-[12px] font-extrabold uppercase tracking-wide text-faint">Saved & invested</p>
            {saved.map((s) => (
              <div key={s.c.id} className="mt-2 flex items-center gap-3">
                <CategoryTile icon={s.c.icon} color={s.c.color} size={28} />
                <span className="flex-1 text-[13px] font-bold">{s.c.name}</span>
                <span className="num text-[12.5px] font-bold">{money(s.spent)} <span className="text-dim">/ {money(s.budget)}</span></span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* H. Upcoming recurring */}
      {ins.is_current && (
        <Card title="Still due this month">
          {upcoming.length === 0 ? (
            <p className="text-[13px] font-medium text-dim">No recurring payments left this month.</p>
          ) : (
            <div className="space-y-2.5">
              {upcoming.map((u, k) => {
                const c = u.category_id != null ? byId.get(u.category_id) : undefined;
                return (
                  <div key={k} className="flex items-center gap-3">
                    {c ? <CategoryTile icon={c.icon} color={c.color} size={30} /> : <Repeat size={18} className="text-faint" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-bold">{u.name}</p>
                      <p className="text-[11.5px] font-semibold text-dim">
                        {new Date(`${u.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                        {c ? ` · ${c.name}` : ""}
                      </p>
                    </div>
                    <span className="num text-[13.5px] font-extrabold">{money(u.amount)}</span>
                  </div>
                );
              })}
              <div className="flex justify-between border-t border-line pt-2.5 text-[13px] font-extrabold">
                <span>Total</span>
                <span className="num">{money(upcoming.reduce((a, u) => a + u.amount, 0))}</span>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

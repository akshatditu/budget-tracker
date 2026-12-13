import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, Check, Repeat, TrendingDown, TrendingUp } from "lucide-react";
import { useV2Insights } from "../../../api/hooks";
import { money, MONTH_NAMES } from "../../../lib/format";
import type { BudgetCategory, V2Insight, V2Insights, V2Year } from "../../../types/api";
import CategoryTile from "../CategoryTile";
import { C, CARD, H2 } from "./tokens";

type ById = Map<number, BudgetCategory>;
const nameOf = (byId: ById, id: number | null) => (id != null ? byId.get(id)?.name : undefined) ?? "A category";

/** Home's Month tab: what's safe to spend, what needs attention, how it compares, where it went. */
export default function MonthTab({ year, month, yv, byId }: { year: number; month: number; yv: V2Year; byId: ById }) {
  const { data: ins } = useV2Insights(year, month);
  const prev = month > 1 ? month - 1 : null;
  const name = MONTH_NAMES[month - 1];
  if (!ins || ins.month !== month) return null;

  if (!ins.created) {
    return (
      <div className="flex flex-col gap-3 lg:gap-5">
        <div className={`${CARD} text-center`}>
          <CalendarPlus size={30} className="mx-auto text-faint" />
          <p className="mt-2 text-[17px] font-extrabold">{name} isn't planned yet</p>
          <p className="mx-auto mt-1 max-w-xs text-[13px] font-medium text-dim">Copy last month's budget or start fresh. Logging opens once it's created.</p>
          <Link to={`/dashboard/budget/${month}`} className="mt-4 inline-flex rounded-full px-5 py-2.5 text-[14px] font-bold text-white" style={{ background: "var(--accent)" }}>
            Plan {name}
          </Link>
        </div>
        {prev && yv.months[prev - 1].created && <Recap year={year} month={prev} yv={yv} byId={byId} />}
      </div>
    );
  }
  return <MonthBody ins={ins} yv={yv} byId={byId} />;
}

/** How the previous month ended, under the plan card of a month not created yet. */
function Recap({ year, month, yv, byId }: { year: number; month: number; yv: V2Year; byId: ById }) {
  const { data: ins } = useV2Insights(year, month);
  if (!ins) return null;
  return (
    <>
      <section className={CARD}>
        <p className="text-[13px] font-bold text-dim lg:text-[14px]">How {MONTH_NAMES[month - 1]} ended</p>
        <p className="mt-2 text-[32px] font-extrabold leading-none tracking-tight tabular-nums">{money(ins.spent)}</p>
        <p className="mt-2 text-[14px] text-dim">spent of <strong className="tabular-nums text-ink">{money(ins.budget)}</strong></p>
      </section>
      <Attention ins={ins} yv={yv} byId={byId} />
    </>
  );
}

/* ---------- Needs attention ---------- */

interface AttentionItem { categoryId: number; why: string; amount: string; sort: number; size: number }

/** One row per category that needs a look, merging what the insights in one scope say about it. */
function attentionItems(ins: V2Insights, yv: V2Year, byId: ById, scope: "month" | "year"): AttentionItem[] {
  const month = MONTH_NAMES[ins.month - 1];
  const per = new Map<number, { reasons: string[]; amount: number; sort: number }>();
  const add = (id: number, reason: string, amount: number, sort: number) => {
    const cur = per.get(id);
    if (cur) cur.reasons.push(reason);
    else per.set(id, { reasons: [reason], amount, sort });
  };
  const by = (k: V2Insight["kind"]) => ins.insights.filter((i) => i.kind === k && i.category_id != null && i.scope === scope);
  by("over_budget").forEach((i) => add(i.category_id!, `Over ${month} budget`, i.amount ?? 0, 0));
  by("pool_over").forEach((i) => add(i.category_id!, `Over its ${yv.year} budget`, i.amount ?? 0, 1));
  by("heading_over").forEach((i) => add(i.category_id!, `Heading over ${month} budget at this pace`, i.amount ?? 0, 2));
  by("above_usual").forEach((i) => add(i.category_id!, `${Math.round(i.pct ?? 0)}% above your usual by now`, i.amount ?? 0, 3));
  if (scope === "month") {
    ins.categories.filter((r) => r.budget == null && r.spent > 0).forEach((r) => add(r.category_id, `Unplanned in ${month}`, r.spent, 4));
  }
  const items: AttentionItem[] = [...per].map(([id, v]) => ({
    categoryId: id, why: v.reasons.join(" · "), amount: `+${money(v.amount)}`, sort: v.sort, size: v.amount,
  }));
  by("pool_burn").forEach((i) => {
    if (!per.has(i.category_id!)) items.push({ categoryId: i.category_id!, why: `Using its ${yv.year} budget faster than the year`, amount: `${Math.round(i.pct ?? 0)}% used`, sort: 5, size: 0 });
  });
  by("recurring_changed").forEach((i) => {
    items.push({ categoryId: i.category_id!, why: `A recurring payment changed from ${money(i.previous ?? 0)}`, amount: money(i.amount ?? 0), sort: 6, size: 0 });
  });
  // Most serious kind first, then the biggest amount.
  return items.filter((i) => byId.has(i.categoryId)).sort((a, b) => a.sort - b.sort || b.size - a.size);
}

function AttentionRows({ items, byId }: { items: AttentionItem[]; byId: ById }) {
  return (
    <div>
      {items.map((a, k) => {
        const c = byId.get(a.categoryId)!;
        return (
          <Link key={`${a.categoryId}-${k}`} to={`/dashboard/activity?category=${a.categoryId}`}
            className="flex items-center gap-3 py-[11px] text-ink lg:gap-3.5 lg:py-3"
            style={{ borderTop: `1px solid ${k === 0 ? "transparent" : C.divider}` }}>
            <CategoryTile icon={c.icon} color={c.color} size={38} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold">{c.name}</span>
              <span className="mt-0.5 block text-[12.5px] text-dim lg:text-[13px]">{a.why}</span>
            </span>
            <span className="shrink-0 text-[14px] font-extrabold tabular-nums lg:text-[15px]" style={{ color: C.over }}>{a.amount}</span>
          </Link>
        );
      })}
    </div>
  );
}

/** One group of the list: its top 3, the rest behind a toggle. */
function AttentionGroup({ title, items, byId, more }: { title?: string; items: AttentionItem[]; byId: ById; more?: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="mt-2 lg:mt-3">
      {title && <h3 className="text-[12px] font-extrabold uppercase tracking-wide text-faint">{title}</h3>}
      <AttentionRows items={open ? items : items.slice(0, 3)} byId={byId} />
      {items.length > 3 && (
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="mt-0.5 min-h-10 text-[14px] font-bold" style={{ color: "var(--accent)" }}>
          {open ? "Show less" : `Show ${items.length - 3} more`}
        </button>
      )}
      {more}
    </div>
  );
}

function Attention({ ins, yv, byId }: { ins: V2Insights; yv: V2Year; byId: ById }) {
  const month = attentionItems(ins, yv, byId, "month");
  const year = attentionItems(ins, yv, byId, "year");

  // A finished month can't be changed: a short look back instead of a to-do list.
  if (!ins.is_current) {
    const over = month.filter((i) => i.sort === 0 || i.sort === 4);
    const budgeted = ins.categories.filter((r) => r.budget != null && r.budget > 0);
    return (
      <section aria-label={`Where ${MONTH_NAMES[ins.month - 1]} went over`} className={`${CARD} min-w-0 lg:flex-1 lg:basis-[420px]`}>
        <h2 className={H2}>Where {MONTH_NAMES[ins.month - 1]} went over</h2>
        {over.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-[14px] text-dim"><Check size={16} style={{ color: "var(--accent)" }} /> Every budget held.</p>
        ) : (
          <>
            <p className="mt-1 text-[13px] text-dim lg:text-[14px]">
              {over.filter((i) => i.sort === 0).length} of {budgeted.length} budgets went over{over.length > 3 ? ". The biggest:" : "."}
            </p>
            <AttentionRows items={over.slice(0, 3)} byId={byId} />
          </>
        )}
      </section>
    );
  }

  const total = month.length + year.length;
  return (
    <section aria-label="Needs attention" className={`${CARD} min-w-0 lg:flex-1 lg:basis-[420px]`}>
      <div className="flex items-center gap-2.5">
        <h2 className={H2}>Needs attention</h2>
        {total > 0 && (
          <span className="rounded-full px-2 py-0.5 text-[12px] font-extrabold tabular-nums" style={{ background: C.overSoft, color: C.over }}>{total}</span>
        )}
      </div>
      {total === 0 && (
        <p className="mt-3 flex items-center gap-2 text-[14px] text-dim"><Check size={16} style={{ color: "var(--accent)" }} /> Nothing needs a look right now.</p>
      )}
      <AttentionGroup title={year.length ? "This month" : undefined} items={month} byId={byId} />
      <AttentionGroup title="This year" items={year} byId={byId}
        more={<Link to="/dashboard?view=year" className="mt-0.5 inline-flex min-h-10 items-center text-[14px] font-bold" style={{ color: "var(--accent)" }}>See all annual budgets</Link>} />
    </section>
  );
}

/* ---------- Compared with usual ---------- */

const pctDelta = (now: number, then: number | null) => (then == null || then <= 0 ? null : ((now - then) / then) * 100);

/** "a little more than November" / "well under your 3-month average". */
function phrase(d: number | null, what: string): string | null {
  if (d == null) return null;
  if (Math.abs(d) < 5) return `about the same as ${what}`;
  if (d > 0) return `${d > 15 ? "well above" : "a little more than"} ${what}`;
  return `${d < -15 ? "well under" : "a little less than"} ${what}`;
}

function Compared({ ins, byId }: { ins: V2Insights; byId: ById }) {
  const lastName = MONTH_NAMES[(ins.month + 10) % 12];
  const dLast = pctDelta(ins.spent, ins.compare.last_month);
  const dAvg = pctDelta(ins.spent, ins.compare.average);
  const n = ins.compare.average_months || 3;
  const parts = [phrase(dLast, lastName), phrase(dAvg, `your ${n}-month average`)].filter(Boolean) as string[];
  const summary = parts.length ? `${parts.join(", ")}.` : "Not enough history to compare yet.";
  const byDay = ins.is_current ? `, by day ${ins.day}` : "";
  const movers = ins.categories
    .map((r) => ({ r, base: r.average ?? r.last_month }))
    .filter((x) => x.base != null && Math.abs(x.r.spent - x.base) >= 1)
    .sort((a, b) => Math.abs(b.r.spent - b.base!) - Math.abs(a.r.spent - a.base!))
    .slice(0, 3);

  const stat = (label: string, d: number | null, sub: string) => (
    <div className="rounded-[12px] px-3 py-3 lg:rounded-[14px] lg:px-4 lg:py-3.5" style={{ background: C.soft }}>
      <div className="text-[11.5px] font-bold text-dim lg:text-[12px]">{label}</div>
      {d == null ? (
        <div className="mt-1 text-[14px] font-bold text-dim">No history yet</div>
      ) : (
        <div className="mt-1 flex items-center gap-1 text-[22px] font-extrabold tabular-nums lg:mt-1.5 lg:text-[24px]" style={{ color: d > 0 ? C.over : C.under }}>
          {d > 0 ? "+" : "−"}{Math.abs(Math.round(d))}%
        </div>
      )}
      <div className="text-[12px] tabular-nums text-dim lg:text-[13px]">{sub}</div>
    </div>
  );

  return (
    <section aria-label="Compared with usual" className={`${CARD} flex min-w-0 flex-col gap-3 lg:flex-1 lg:basis-[420px] lg:gap-4`}>
      <div>
        <h2 className={H2}>Compared with usual</h2>
        <p className="mt-1 text-[13px] text-dim first-letter:uppercase lg:text-[14px]">{summary}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:gap-3">
        {stat(`vs ${lastName}${byDay}`, dLast, ins.compare.last_month == null ? "" : `${money(ins.compare.last_month)} last month`)}
        {stat(`vs ${n}-month average${byDay}`, dAvg, ins.compare.average == null ? "" : `${money(ins.compare.average)} usual`)}
      </div>
      {movers.length > 0 && (
        <div>
          <div className="hidden text-[12px] font-bold text-dim lg:block">Biggest changes</div>
          {movers.map(({ r, base }) => {
            const up = r.spent > base!;
            return (
              <div key={r.category_id} className="flex items-center justify-between gap-3 py-2 text-[13.5px] lg:py-[9px] lg:text-[14px]" style={{ borderTop: `1px solid ${C.divider}` }}>
                <span className="truncate font-semibold">{nameOf(byId, r.category_id)}</span>
                <span className="font-extrabold tabular-nums" style={{ color: up ? C.over : C.under }}>{up ? "+" : "−"}{money(Math.abs(r.spent - base!))}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------- Where it went ---------- */

function WhereItWent({ ins, byId }: { ins: V2Insights; byId: ById }) {
  const [open, setOpen] = useState(false);
  const rows = ins.categories.filter((r) => byId.has(r.category_id));
  // A finished month reads as over/under its budgets, most over first.
  const done = !ins.is_current && ins.day > 0;
  const delta = (r: (typeof rows)[number]) => r.spent - (r.budget ?? 0);
  const used = rows.filter((r) => r.spent > 0).sort((a, b) => (done ? delta(b) - delta(a) : 0));
  const untouched = rows.filter((r) => r.spent === 0 && r.budget != null);
  return (
    <section aria-label={`Where ${MONTH_NAMES[ins.month - 1]} went`} className={`${CARD} min-w-0 lg:flex-[2_1_520px]`}>
      <div className="flex flex-col gap-0.5 lg:flex-row lg:flex-wrap lg:items-baseline lg:justify-between lg:gap-3">
        <h2 className={H2}>Where {MONTH_NAMES[ins.month - 1]} went</h2>
        <span className="text-[13px] text-dim">
          {used.length} of {rows.length} categories used{ins.is_current ? " so far" : ""}
        </span>
      </div>
      {used.length === 0 && <p className="mt-3 text-[14px] text-dim">No spending yet.</p>}
      <div className="mt-2 lg:mt-2.5">
        {used.map((r, k) => {
          const c = byId.get(r.category_id)!;
          const unplanned = r.budget == null;
          const over = !unplanned && r.spent > r.budget!;
          const pct = unplanned || !(r.budget! > 0) ? 100 : Math.min(r.spent / r.budget!, 1) * 100;
          const bar = over || unplanned ? C.overBar : "var(--accent)";
          const under = done && !unplanned && !over;
          const subColor = over || unplanned ? C.over : under && r.spent < r.budget! ? C.under : "var(--dim)";
          const underBy = under ? r.budget! - r.spent : 0;
          const subShort = unplanned ? "Unplanned" : over ? `${money(r.spent - r.budget!)} over` : under ? (underBy >= 1 ? `${money(underBy)} under` : "On budget") : `of ${money(r.budget!)}`;
          const subLong = unplanned ? "Unplanned this month" : over ? `${money(r.spent - r.budget!)} over ${money(r.budget!)} budget` : under ? (underBy >= 1 ? `${money(underBy)} under ${money(r.budget!)} budget` : `On its ${money(r.budget!)} budget`) : `of ${money(r.budget!)}`;
          // Finished: a bar from the middle, left for under and right for over, scaled to the budget.
          const off = unplanned ? 1 : r.budget! > 0 ? Math.min(Math.abs(delta(r)) / r.budget!, 1) : 1;
          const barEl = done ? (
            <span className="relative block h-[5px] overflow-hidden rounded-full lg:h-1.5" style={{ background: C.track }}>
              <span aria-hidden className="absolute inset-y-0 left-1/2 w-px" style={{ background: "var(--dim)" }} />
              <span className="absolute inset-y-0" style={over || unplanned
                ? { left: "50%", width: `${off * 50}%`, background: C.overBar }
                : { right: "50%", width: `${off * 50}%`, background: "var(--accent)" }} />
            </span>
          ) : (
            <span className="block h-[5px] overflow-hidden rounded-full lg:h-1.5" style={{ background: C.track }}>
              <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: bar }} />
            </span>
          );
          return (
            <Link key={r.category_id} to={`/dashboard/activity?category=${r.category_id}`}
              className="flex items-center gap-3 py-[11px] text-ink lg:gap-3.5 lg:py-3" style={{ borderTop: `1px solid ${k === 0 ? "transparent" : C.divider}` }}>
              <CategoryTile icon={c.icon} color={c.color} size={38} />
              <span className="flex min-w-0 flex-1 flex-col gap-[7px] lg:gap-2">
                <span className="flex justify-between gap-2">
                  <span className="truncate text-[14.5px] font-bold lg:text-[15px]">{c.name}</span>
                  <span className="text-[14.5px] font-extrabold tabular-nums lg:hidden">{money(r.spent)}</span>
                </span>
                {barEl}
                <span className="text-[12px] font-semibold tabular-nums lg:hidden" style={{ color: subColor }}>{subLong}</span>
              </span>
              <span className="hidden w-[120px] shrink-0 text-right lg:block">
                <span className="block text-[15px] font-extrabold tabular-nums">{money(r.spent)}</span>
                <span className="mt-0.5 block text-[12.5px] font-semibold tabular-nums" style={{ color: subColor }}>{subShort}</span>
              </span>
            </Link>
          );
        })}
      </div>
      {untouched.length > 0 && (
        <div className="mt-1.5 pt-1 lg:pt-3" style={{ borderTop: `1px solid ${C.divider}` }}>
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="min-h-10 text-[14px] font-bold" style={{ color: "var(--accent)" }}>
            {open ? "Hide untouched categories" : `Show ${untouched.length} untouched ${untouched.length === 1 ? "category" : "categories"}`}
          </button>
          {open && (
            <div className="mt-1.5 flex flex-wrap gap-1.5 pb-1 lg:gap-2">
              {untouched.map((r) => (
                <span key={r.category_id} className="rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold tabular-nums lg:px-3 lg:text-[13px]" style={{ background: C.soft, color: "var(--dim)" }}>
                  {nameOf(byId, r.category_id)} · {money(r.budget!)}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- Saved this month ---------- */

function Saved({ month, yv, byId }: { month: number; yv: V2Year; byId: ById }) {
  const rows = yv.categories
    .filter((c) => byId.get(c.category_id)?.is_investment && (c.spent_by_month[month - 1] > 0 || c.budget_by_month[month - 1] > 0))
    .map((c) => ({ c: byId.get(c.category_id)!, spent: c.spent_by_month[month - 1], budget: c.budget_by_month[month - 1] }))
    .sort((a, b) => b.budget - a.budget);
  if (rows.length === 0) return null;
  const saved = rows.reduce((a, r) => a + r.spent, 0);
  const planned = rows.reduce((a, r) => a + r.budget, 0);
  return (
    <section aria-label="Saved this month" className={`${CARD} flex min-w-0 flex-col gap-2 lg:flex-[1_1_300px] lg:gap-4`}>
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className={H2}>Saved this month</h2>
          {planned > 0 && <span className="text-[13px] tabular-nums text-dim lg:hidden">of {money(planned)}</span>}
        </div>
        <div className="mt-1.5 text-[28px] font-extrabold tabular-nums tracking-tight lg:mt-2.5 lg:text-[32px]">{money(saved)}</div>
        {planned > 0 && <div className="hidden text-[14px] tabular-nums text-dim lg:block">of {money(planned)} planned</div>}
        <div className="mt-2.5 h-2 overflow-hidden rounded-full lg:mt-3" style={{ background: C.violetSoft }}>
          <div className="h-full rounded-full" style={{ width: `${planned > 0 ? Math.min(saved / planned, 1) * 100 : 100}%`, background: C.violet }} />
        </div>
      </div>
      <div>
        {rows.map((r) => {
          const done = r.budget > 0 && r.spent >= r.budget;
          return (
            <div key={r.c.id} className="flex items-center justify-between gap-2.5 py-[9px] lg:py-2.5" style={{ borderTop: `1px solid ${C.divider}` }}>
              <span className="truncate text-[14px] font-bold">{r.c.name}</span>
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[12.5px] font-bold tabular-nums lg:text-[13px]"
                style={done ? { background: C.violetSoft, color: C.violetText } : { background: C.soft, color: "var(--dim)" }}>
                {money(r.spent)} of {money(r.budget)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- The month ---------- */

function MonthBody({ ins, yv, byId }: { ins: V2Insights; yv: V2Year; byId: ById }) {
  const name = MONTH_NAMES[ins.month - 1];
  const safe = ins.safe_to_spend;
  const left = safe ? safe.left : ins.budget - ins.spent;
  const spentPct = ins.budget > 0 ? Math.min(ins.spent / ins.budget, 1) * 100 : ins.spent > 0 ? 100 : 0;
  const share = ins.days_in_month ? ins.day / ins.days_in_month : 0;
  // Recurring payments (rent on the 1st) are planned, so pace leaves them out of both sides:
  // expected = recurring due by today + an even share of the rest of the budget.
  const fixedDue = ins.categories.reduce((a, r) => a + Math.min(r.fixed_to_date, r.spent), 0);
  const flexExpected = ins.flex.budget * share;
  const expected = fixedDue + flexExpected;
  const pacePct = ins.budget > 0 ? Math.min(expected / ins.budget, 1) * 100 : share * 100;
  const ahead = ins.flex.spent - flexExpected;
  const hasFixed = fixedDue > 0;
  // Which categories put the month ahead of an even pace, recurring payments left out.
  const drivers = ins.categories
    .filter((r) => r.budget != null && byId.has(r.category_id))
    .map((r) => ({
      name: byId.get(r.category_id)!.name,
      by: (r.spent - Math.min(r.fixed_to_date, r.spent)) - Math.max(r.budget! - r.fixed, 0) * share,
    }))
    .filter((d) => d.by > 0)
    .sort((a, b) => b.by - a.by)
    .slice(0, 2)
    .map((d) => d.name)
    .join(" and ");
  const isAhead = ins.is_current ? ahead > 0 : ins.spent > ins.budget;
  const panelBg = isAhead ? C.overSoft : "color-mix(in srgb, var(--accent) 10%, var(--surface))";
  const panelRule = isAhead ? "color-mix(in srgb, var(--warn) 22%, var(--surface))" : "color-mix(in srgb, var(--accent) 20%, var(--surface))";
  const upcoming = ins.upcoming.filter((u) => !u.is_investment);
  // Only worth saying while the month can still change, and once some income is known.
  const overPlan = ins.is_current && ins.plan.income > 0 ? ins.plan.spending + ins.plan.savings - ins.plan.income : 0;
  const fmtDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  const paceTitle = !ins.is_current ? (isAhead ? "Finished over budget" : "Finished within budget")
    : isAhead ? "Running ahead of pace" : "On or under pace";
  const paceText = !ins.is_current
    ? <>{name} ended at <strong className="tabular-nums text-ink">{money(ins.spent)}</strong> of {money(ins.budget)}{isAhead ? <>, <strong className="tabular-nums text-ink">{money(ins.spent - ins.budget)} over</strong></> : null}.</>
    : isAhead
      ? <>By day {ins.day} you'd usually be at <span className="tabular-nums">{money(expected)}</span>{hasFixed ? <> (including <span className="tabular-nums">{money(fixedDue)}</span> of recurring payments)</> : null}. You're <strong className="tabular-nums text-ink">{money(ahead)} ahead</strong>{drivers ? `, mostly from ${drivers}` : ""}.</>
      : <>By day {ins.day} even pace is <span className="tabular-nums">{money(expected)}</span>{hasFixed ? <>, counting <span className="tabular-nums">{money(fixedDue)}</span> of recurring payments as due</> : null}. You're <strong className="tabular-nums text-ink">{money(-ahead)} under</strong>.</>;
  const mobileNote = !ins.is_current ? paceText
    : isAhead
      ? <><strong className="text-ink">{money(ahead)} ahead of pace.</strong> Even pace by day {ins.day} is <span className="tabular-nums">{money(expected)}</span>.{drivers ? ` ${drivers} came in high.` : ""}</>
      : <><strong className="text-ink">{money(-ahead)} under pace.</strong> Even pace by day {ins.day} is <span className="tabular-nums">{money(expected)}</span>.</>;

  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      {/* Safe to spend + pace */}
      <section aria-label="Safe to spend" className="flex flex-col gap-4 rounded-[20px] border border-line bg-surface p-5 lg:flex-row lg:flex-wrap lg:gap-7 lg:rounded-[22px] lg:p-7">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-[2_1_440px] lg:gap-5">
          <div>
            <div className="text-[13px] font-bold text-dim lg:text-[14px]">{ins.is_current ? `Safe to spend in ${name}` : `Left from ${name}'s budget`}</div>
            <div className="mt-2 text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums lg:mt-2.5 lg:text-[60px]"
              style={left < 0 ? { color: C.over } : undefined}>
              {left < 0 ? "−" : ""}{money(Math.abs(left))}
            </div>
            {safe && (
              <div className="mt-2 text-[14.5px] text-dim lg:mt-2.5 lg:text-[16px]">
                <strong className="tabular-nums text-ink">{money(safe.per_day)} a day</strong> for <span className="hidden lg:inline">the next </span>{safe.days_left} {safe.days_left === 1 ? "day" : "days"}
                {safe.upcoming > 0 && <>, after {money(safe.upcoming)} still due</>}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2 lg:gap-2.5">
            <div role="img" aria-label={`${money(ins.spent)} of ${money(ins.budget)} spent${ins.is_current ? `; even pace by today is ${money(expected)}` : ""}`}
              className="relative h-2.5 rounded-full lg:h-3" style={{ background: C.track }}>
              <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${spentPct}%`, background: ins.spent > ins.budget ? C.overBar : "var(--accent)" }} />
              {ins.is_current && <div className="absolute -inset-y-1 w-0.5 rounded-sm bg-ink lg:-inset-y-[5px]" style={{ left: `${pacePct}%` }} />}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-dim lg:text-[14px]">
              <span><strong className="tabular-nums text-ink">{money(ins.spent)}</strong> spent</span>
              {ins.is_current && <span className="hidden items-center gap-1.5 lg:flex"><span className="h-3 w-0.5 rounded-sm bg-ink" />Even pace by today</span>}
              <span><span className="lg:hidden">of</span><span className="hidden lg:inline">Budget</span> <strong className="tabular-nums text-ink">{money(ins.budget)}</strong></span>
            </div>
            {ins.is_current && ins.above_share >= 1 && (
              <p className="text-[12.5px] text-dim lg:text-[13px]">
                Includes <strong className="tabular-nums text-ink">{money(ins.above_share)}</strong> above an even monthly share of your annual budgets, usually left over from earlier months.
              </p>
            )}
          </div>
        </div>

        {/* Mobile: a short pace note. Desktop: the pace panel with income and invested. */}
        <div className="flex items-start gap-3 rounded-[14px] p-3.5 lg:hidden" style={{ background: panelBg }}>
          <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[9px] bg-surface" style={{ color: isAhead ? C.over : C.under }}>
            {isAhead ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
          </span>
          <p className="text-[13.5px] leading-normal text-dim">{mobileNote}</p>
        </div>
        <div className="hidden min-w-0 flex-col justify-between gap-[18px] rounded-2xl p-[22px] lg:flex lg:flex-[1_1_280px]" style={{ background: panelBg }}>
          <div className="flex flex-col gap-2">
            <span className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-surface" style={{ color: isAhead ? C.over : C.under }}>
              {isAhead ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
            </span>
            <div className="text-[17px] font-extrabold">{paceTitle}</div>
            <p className="text-[14px] leading-[1.55] text-dim">{paceText}</p>
          </div>
          <div className="flex gap-5 pt-3.5 text-[13px] text-dim" style={{ borderTop: `1px solid ${panelRule}` }}>
            <span>Income <strong className="mt-0.5 block text-[15px] tabular-nums text-ink">{money(ins.income)}</strong></span>
            <span>Invested <strong className="mt-0.5 block text-[15px] tabular-nums text-ink">{money(ins.invested)}</strong></span>
          </div>
        </div>
      </section>

      {overPlan > 0 && (
        <p role="note" className="flex items-start gap-2.5 rounded-[14px] px-4 py-3 text-[13.5px] text-dim lg:text-[14px]" style={{ background: C.overSoft }}>
          <TrendingUp size={17} className="mt-0.5 shrink-0" style={{ color: C.over }} />
          <span>
            {name}'s plan is <strong className="tabular-nums text-ink">{money(ins.plan.spending)}</strong> to spend
            {ins.plan.savings > 0 && <> and <strong className="tabular-nums text-ink">{money(ins.plan.savings)}</strong> to save</>}, which is{" "}
            <strong className="tabular-nums" style={{ color: C.over }}>{money(overPlan)} more</strong> than its <strong className="tabular-nums text-ink">{money(ins.plan.income)}</strong> income.
          </span>
        </p>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start lg:gap-5">
        <Attention ins={ins} yv={yv} byId={byId} />
        <Compared ins={ins} byId={byId} />
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start lg:gap-5">
        <WhereItWent ins={ins} byId={byId} />
        <Saved month={ins.month} yv={yv} byId={byId} />
      </div>

      {ins.is_current && (
        upcoming.length === 0 ? (
          <p className="flex items-center gap-2 px-1 text-[14px] text-dim"><Check size={18} strokeWidth={2.2} style={{ color: "var(--accent)" }} />No recurring payments left this month.</p>
        ) : (
          <p className="flex items-start gap-2 px-1 text-[14px] text-dim">
            <Repeat size={17} className="mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
            <span>
              <strong className="tabular-nums text-ink">{money(upcoming.reduce((a, u) => a + u.amount, 0))}</strong> still due this month:{" "}
              {upcoming.map((u) => `${u.name} on ${fmtDay(u.date)}`).join(", ")}.
            </span>
          </p>
        )
      )}
    </div>
  );
}

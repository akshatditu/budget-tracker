import { useState, type CSSProperties, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronRight, Plus, TrendingDown, TrendingUp, X } from "lucide-react";
import { useV2BudgetMutations, useV2Categories, useV2Year } from "../../api/hooks";
import { errorDetail } from "../../lib/api";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import type { BudgetCategory, V2Year, V2YearCategory, V2YearMonth } from "../../types/api";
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
      {tab === "monthly" ? <Months key={year} yv={yv} year={year} /> : <Annual yv={yv} year={year} />}
    </div>
  );
}

type Status = "under" | "over" | "current" | "planned" | "unplanned";
type Filter = "all" | "under" | "over";

const STATUS_LABEL: Record<Status, string> = {
  under: "under budget",
  over: "over budget",
  current: "in progress",
  planned: "planned",
  unplanned: "not planned",
};

const TONE: Record<"under" | "over" | "muted", CSSProperties> = {
  under: { background: "var(--accentSoft)", color: "var(--accent2)" },
  over: { background: "color-mix(in srgb, var(--neg) 14%, transparent)", color: "var(--neg)" },
  muted: { background: "var(--surface2)", color: "var(--dim)" },
};

/** Where a month stands. Months that are over are done, so they end under or over. */
function statusOf(m: V2YearMonth, current: number | null, lapsedUpTo: number): Status {
  if (!m.created) return "unplanned";
  if (m.month === current) return "current";
  if (m.month <= lapsedUpTo) return m.spent > m.budget ? "over" : "under";
  return "planned";
}

/** Monthly tab: this month up front, the year as a strip of bars, and every other
 *  month tucked into lists that open when you want them. */
function Months({ yv, year }: { yv: V2Year; year: number }) {
  const { data: categories = [] } = useV2Categories();
  const [selected, setSelected] = useState<number | null>(null);
  const now = new Date();
  const thisYear = now.getFullYear();
  const current = thisYear === year ? now.getMonth() + 1 : null;
  // Months already over: all of a past year, none of a future one.
  const lapsedUpTo = year < thisYear ? 12 : year > thisYear ? 0 : now.getMonth();
  const savingIds = new Set(categories.filter((c) => c.is_investment).map((c) => c.id));
  const savingsPlan = (m: number) =>
    yv.categories.filter((c) => savingIds.has(c.category_id)).reduce((t, c) => t + (c.budget_by_month[m - 1] ?? 0), 0);
  const status = (m: V2YearMonth) => statusOf(m, current, lapsedUpTo);

  const cur = yv.months.find((m) => m.month === current);
  const past = yv.months.filter((m) => m.month <= lapsedUpTo).reverse();
  const upcoming = yv.months.filter((m) => m.month > lapsedUpTo && m.month !== current);
  const sel = yv.months.find((m) => m.month === selected);

  return (
    <div className="space-y-4">
      {cur && <ThisMonth m={cur} year={year} now={now} />}
      <YearStrip year={year} months={yv.months} status={status} selected={selected} onSelect={setSelected} saved={savingIds.size > 0 ? yv.totals.saved : null}>
        {sel && (
          <MonthDetail m={sel} status={status(sel)} savingsPlan={savingsPlan(sel.month)} hasSavings={savingIds.size > 0} onClose={() => setSelected(null)} />
        )}
      </YearStrip>
      {past.length > 0 && <MonthList title="Past months" months={past} status={status} defaultOpen={!cur} filterable />}
      {upcoming.length > 0 && (
        <MonthList title="Upcoming months" months={upcoming} status={status} defaultOpen={!cur && past.length === 0} />
      )}
    </div>
  );
}

/** The current month: what's left to spend, a marker for where spending would
 *  normally be by today, and a daily allowance for the rest of the month. */
function ThisMonth({ m, year, now }: { m: V2YearMonth; year: number; now: Date }) {
  const name = MONTH_NAMES[m.month - 1];
  const link = `/dashboard/budget/${m.month}`;
  if (!m.created) {
    return (
      <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-line bg-surface p-5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="text-[16px] font-extrabold">{name} isn't planned yet</p>
          <p className="mt-0.5 text-[13px] font-medium text-dim">
            Set a budget to see what's left as you spend{m.income > 0 ? ` · ${money(m.income)} income logged` : ""}.
          </p>
        </div>
        <Link to={link} className="pill-accent self-start rounded-full px-4 py-2 text-[13px] font-bold sm:self-auto">
          Plan {name}
        </Link>
      </section>
    );
  }

  const days = new Date(year, m.month, 0).getDate();
  const day = now.getDate();
  const daysLeft = days - day + 1;
  const left = m.budget - m.spent;
  const expected = (m.budget * day) / days;
  const ahead = m.spent - expected;
  const PaceIcon = ahead > 0 ? TrendingUp : TrendingDown;

  return (
    <section className="flex flex-col gap-5 rounded-[var(--radius)] border border-line bg-surface p-5 lg:flex-row lg:p-6">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-[2]">
        <div className="flex items-center gap-2 text-[14px]">
          <span className="font-extrabold">{name}</span>
          <span className="font-medium text-dim">
            · {daysLeft} {daysLeft === 1 ? "day" : "days"} left
          </span>
          <Link to={link} className="ml-auto flex items-center gap-0.5 text-[13px] font-bold text-[var(--accent2)]">
            Open <ChevronRight size={15} />
          </Link>
        </div>
        <div>
          <p className={`num text-[40px] font-extrabold leading-none tracking-tight lg:text-[52px] ${left < 0 ? "text-neg" : ""}`}>
            {money(Math.abs(left))}
          </p>
          <p className="mt-2 text-[14.5px] font-medium text-dim">{left < 0 ? "over budget this month" : "left to spend this month"}</p>
        </div>
        <div>
          <div className="relative">
            <ProgressBar value={m.spent} max={m.budget} />
            <span aria-hidden className="absolute -bottom-1 -top-1 w-0.5 rounded-full bg-ink" style={{ left: `${(day / days) * 100}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12.5px] font-medium text-dim">
            <span>
              <span className="num font-bold text-ink">{money(m.spent)}</span> spent
            </span>
            <span className="hidden items-center gap-1.5 sm:flex">
              <span className="h-3 w-0.5 rounded-full bg-ink" />
              Expected by today
            </span>
            <span>
              of <span className="num font-bold text-ink">{money(m.budget)}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col justify-center gap-3 rounded-[var(--radiusSm)] p-4 lg:flex-1 lg:p-5" style={{ background: "var(--accentSoft)" }}>
        {left > 0 && (
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--accent2)]">Daily allowance</p>
            <p className="num mt-1 text-[24px] font-extrabold">
              {money(left / daysLeft)}
              <span className="text-[13px] font-bold text-dim"> / day</span>
            </p>
            <p className="mt-0.5 text-[12.5px] font-medium text-dim">Stay under this each day to finish {name} on budget.</p>
          </div>
        )}
        <div className="flex items-start gap-2">
          <PaceIcon size={16} className="mt-0.5 shrink-0" style={{ color: ahead > 0 ? "var(--warn)" : "var(--pos)" }} />
          <p className="text-[12.5px] font-medium text-dim">
            <span className="num font-bold text-ink">
              {money(Math.abs(ahead))} {ahead > 0 ? "above" : "below"} pace.
            </span>{" "}
            By today you'd usually have spent <span className="num">{money(expected)}</span>.
          </p>
        </div>
      </div>
    </section>
  );
}

/** The year as twelve bars, each filled by how much of its budget went. Tapping a
 *  bar opens that month's numbers underneath (passed in as children). */
function YearStrip({
  year,
  months,
  status,
  selected,
  onSelect,
  saved,
  children,
}: {
  year: number;
  months: V2YearMonth[];
  status: (m: V2YearMonth) => Status;
  selected: number | null;
  onSelect: (month: number | null) => void;
  /** Saved so far this year, every month counted (null when there are no Savings categories). */
  saved: number | null;
  children: ReactNode;
}) {
  const done = months.filter((m) => ["under", "over"].includes(status(m)));
  const over = done.filter((m) => status(m) === "over").length;
  const savedNote = saved != null ? ` · ${money(saved)} saved in ${year}` : "";
  const summary = done.length
    ? `${done.length - over} of ${done.length} months under budget${savedNote}`
    : `Months show up here as they finish.${savedNote}`;
  const fill = (s: Status) =>
    s === "over" ? "var(--neg)" : s === "under" ? "var(--accent)" : s === "current" ? "color-mix(in srgb, var(--accent) 45%, transparent)" : "transparent";
  const legend: [string, string][] = [
    ["Under budget", "var(--accent)"],
    ["Over budget", "var(--neg)"],
    ["This month", "color-mix(in srgb, var(--accent) 45%, transparent)"],
  ];

  return (
    <section className="rounded-[var(--radius)] border border-line bg-surface p-5 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="text-[16px] font-extrabold">{year} at a glance</h2>
          <p className="text-[13px] font-medium text-dim">{summary}</p>
        </div>
        <div className="flex flex-wrap gap-3 text-[12px] font-semibold text-dim">
          {legend.map(([label, color]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} />
              {label}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-12 gap-1.5 sm:gap-2.5">
        {months.map((m) => {
          const s = status(m);
          const name = MONTH_NAMES[m.month - 1];
          const isSel = m.month === selected;
          const ratio = m.budget > 0 ? Math.min(m.spent / m.budget, 1) : 0;
          return (
            <button
              key={m.month}
              onClick={() => onSelect(isSel ? null : m.month)}
              aria-pressed={isSel}
              aria-label={`${name}, ${STATUS_LABEL[s]}`}
              className="flex min-w-0 flex-col items-center gap-1.5"
            >
              <span className="num hidden h-3.5 text-[10px] font-bold sm:block" style={{ color: s === "over" ? "var(--neg)" : "var(--accent2)" }}>
                {s === "over" ? `+${((m.spent - m.budget) / 1000).toFixed(1)}k` : s === "current" ? "Now" : ""}
              </span>
              <span
                className="relative block h-14 w-full max-w-11 overflow-hidden rounded-[10px] bg-surface2 sm:h-20"
                style={{
                  outline: `2px solid ${isSel ? "var(--text)" : "transparent"}`,
                  outlineOffset: 2,
                  border: s === "unplanned" ? "1px dashed var(--faint)" : undefined,
                }}
              >
                <span className="absolute inset-x-0 bottom-0 rounded-t-[6px]" style={{ height: `${ratio * 100}%`, background: fill(s) }} />
              </span>
              <span className={`text-[11px] sm:text-[12.5px] ${s === "current" || isSel ? "font-extrabold text-ink" : "font-semibold text-dim"}`}>
                <span className="sm:hidden">{name[0]}</span>
                <span className="hidden sm:inline">{name.slice(0, 3)}</span>
              </span>
            </button>
          );
        })}
      </div>

      {children ?? (
        <p className="mt-4 border-t border-line pt-4 text-[12.5px] font-medium text-dim">
          Tap a month to see its income, savings and what was left over.
        </p>
      )}
    </section>
  );
}

/** A small pill with a month's result: how far under or over, or that it's not planned. */
function StatusPill({ m, status }: { m: V2YearMonth; status: Status }) {
  const left = m.budget - m.spent;
  const [text, style]: [string, CSSProperties] =
    status === "over"
      ? [`${money(-left)} over`, TONE.over]
      : status === "under"
        ? [`${money(left)} under`, TONE.under]
        : status === "current"
          ? [left < 0 ? `${money(-left)} over` : `${money(left)} left`, left < 0 ? TONE.over : TONE.muted]
          : status === "planned"
            ? [`${money(m.budget)} planned`, TONE.muted]
            : ["Not planned", TONE.muted];
  return (
    <span className="num shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold" style={style}>
      {text}
    </span>
  );
}

/** The numbers behind one bar of the year strip: income, saved and left over. */
function MonthDetail({
  m,
  status,
  savingsPlan,
  hasSavings,
  onClose,
}: {
  m: V2YearMonth;
  status: Status;
  savingsPlan: number;
  hasSavings: boolean;
  onClose: () => void;
}) {
  const name = MONTH_NAMES[m.month - 1];
  const left = m.income - m.spent - m.invested;
  const stats = [
    { label: "Income", value: money(m.income), sub: m.income > 0 ? null : "none logged", tone: "text-ink" },
    ...(hasSavings ? [{ label: "Saved", value: money(m.invested), sub: savingsPlan > 0 ? `of ${money(savingsPlan)}` : null, tone: "text-pos" }] : []),
    { label: left < 0 ? "Over income" : "Left over", value: money(Math.abs(left)), sub: null, tone: left < 0 ? "text-neg" : "text-ink" },
  ];
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 lg:flex-row lg:items-center lg:gap-5">
      <div className="min-w-0 lg:flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[16px] font-extrabold">{name}</span>
          <StatusPill m={m} status={status} />
        </div>
        <p className="num mt-1 text-[12.5px] font-medium text-dim">
          {m.created ? `Spent ${money(m.spent)} of ${money(m.budget)}` : "No budget set"}
        </p>
      </div>
      {m.created && (
        <div className={`grid gap-2 lg:flex-[2] ${stats.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {stats.map((x) => (
            <div key={x.label} className="min-w-0 rounded-[var(--radiusSm)] bg-surface2 px-2.5 py-2">
              <p className="truncate text-[10.5px] font-bold uppercase tracking-wide text-faint">{x.label}</p>
              <p className={`num mt-0.5 truncate text-[14px] font-extrabold ${x.tone}`}>{x.value}</p>
              {x.sub && <p className="num truncate text-[11px] font-semibold text-dim">{x.sub}</p>}
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Link to={`/dashboard/budget/${m.month}`} className="pill-accent rounded-full px-3.5 py-2 text-[12.5px] font-bold">
          {m.created ? `Open ${name}` : `Plan ${name}`}
        </Link>
        <button onClick={onClose} aria-label="Close month details" className="grid h-9 w-9 place-items-center rounded-full bg-surface2 text-dim">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

/** A collapsible list of months, one line each. Past months can be filtered to
 *  just the ones that went under or over. */
function MonthList({
  title,
  months,
  status,
  defaultOpen,
  filterable = false,
}: {
  title: string;
  months: V2YearMonth[];
  status: (m: V2YearMonth) => Status;
  defaultOpen: boolean;
  filterable?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [filter, setFilter] = useState<Filter>("all");
  const underCount = months.filter((m) => status(m) === "under").length;
  const overCount = months.filter((m) => status(m) === "over").length;
  const shown = months.filter((m) => filter === "all" || status(m) === filter);
  const sub = filterable
    ? `${months.length} months · ${underCount} under budget, ${overCount} over`
    : `${months.length} months · ${months.filter((m) => m.created).length} planned`;
  const chips: [Filter, string, number][] = [
    ["all", "All", months.length],
    ["under", "Under budget", underCount],
    ["over", "Over budget", overCount],
  ];

  return (
    <section className="overflow-hidden rounded-[var(--radius)] border border-line bg-surface">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-extrabold">{title}</span>
          <span className="block text-[12.5px] font-medium text-dim">{sub}</span>
        </span>
        <span className="text-[13px] font-bold text-[var(--accent2)]">{open ? "Hide" : "Show"}</span>
        <ChevronDown size={17} className={`text-[var(--accent2)] transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-5 pb-2">
          {filterable && (
            <div className="mb-3 flex flex-wrap gap-2">
              {chips.map(([key, label, count]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  aria-pressed={filter === key}
                  className="rounded-full px-3.5 py-1.5 text-[12.5px] font-bold"
                  style={filter === key ? { background: "var(--text)", color: "var(--surface)" } : { background: "var(--surface2)", color: "var(--dim)" }}
                >
                  {label} <span className="num opacity-70">{count}</span>
                </button>
              ))}
            </div>
          )}
          {shown.map((m) => (
            <MonthRow key={m.month} m={m} status={status(m)} />
          ))}
        </div>
      )}
    </section>
  );
}

/** One line in a month list; opens that month's page. */
function MonthRow({ m, status }: { m: V2YearMonth; status: Status }) {
  const spentLine = m.created ? `${money(m.spent)} of ${money(m.budget)}` : "Not planned yet";
  return (
    <Link
      to={`/dashboard/budget/${m.month}`}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t border-line py-3 sm:grid-cols-[120px_minmax(0,1fr)_200px_auto]"
    >
      <span className="min-w-0">
        <span className="block text-[14px] font-bold">{MONTH_NAMES[m.month - 1]}</span>
        <span className="num block text-[12px] font-medium text-dim sm:hidden">{spentLine}</span>
      </span>
      <span className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
        <ProgressBar value={m.spent} max={m.budget} />
      </span>
      <span className="num hidden text-[12.5px] font-medium text-dim sm:block">{spentLine}</span>
      <StatusPill m={m} status={status} />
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
  const spending = planned.filter((s) => !s.is_investment);
  const savings = planned.filter((s) => s.is_investment);
  const { totals } = yv;
  const editCat = editing != null ? byId.get(editing) : undefined;
  const editStats = planned.find((s) => s.category_id === editing);

  const card = (s: V2YearCategory) => {
    const c = byId.get(s.category_id)!;
    // The card shows what actually happened; the forecast gets its own, plainly worded line.
    const note = !s.annual
      ? (s.allocated > 0 ? `Set the amount · ${money(s.allocated)} already in months` : "Set the amount for the year")
      : s.is_investment
        ? null
        : (s.pool ?? 0) < 0
          ? `Heading for ${money(-(s.pool ?? 0))} over once open months use their budgets`
          : `${money(s.pool ?? 0)} left to plan into months`;
    return (
      <BudgetCard
        key={c.id}
        category={c}
        amount={s.annual ?? 0}
        spent={s.spent}
        note={note}
        onEdit={() => setEditing(c.id)}
        onRemove={() => setAnnual.mutate({ categoryId: c.id, amount: null })}
      />
    );
  };
  const tile = (label: string, value: number, plan: number, saving: boolean) => {
    const diff = value - plan;
    return (
      <div className="rounded-[var(--radiusSm)] border border-line bg-surface p-3.5">
        <p className="text-[10.5px] font-bold uppercase tracking-wide text-faint">{label}</p>
        <p className="num mt-1 text-[18px] font-extrabold">{money(value)}</p>
        <p className="text-[12px] font-medium text-dim">
          of {money(plan)} plan
          {plan > 0 && diff > 0 && (
            <span className={`font-bold ${saving ? "text-[var(--accent2)]" : "text-neg"}`}> · {money(diff)} {saving ? "ahead" : "over"}</span>
          )}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {planned.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {tile("Spent so far", totals.spent, totals.spending_plan, false)}
          {tile("Saved so far", totals.saved, totals.savings_plan, true)}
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
          <div className="grid gap-2.5 md:grid-cols-2">{spending.map(card)}</div>
        )}
      </Card>

      {savings.length > 0 && (
        <Card title={`${year} savings goals`}>
          <div className="grid gap-2.5 md:grid-cols-2">{savings.map(card)}</div>
        </Card>
      )}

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

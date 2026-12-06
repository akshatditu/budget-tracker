/** Charts for the v2 Home page. Colours come from the app's CSS variables (and category
 *  colours), so every theme works without chart-specific code. */
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, moneyChart, MONTH_SHORT, type ChartValue } from "../../../lib/format";

const TICK = { fill: "var(--dim)", fontSize: 11, fontFamily: "var(--font-num)" };
const TOOLTIP_STYLE = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radiusSm)",
  boxShadow: "var(--shadow)",
  fontSize: 12,
};
const TOOLTIP_LABEL = { color: "var(--text)", fontWeight: 700 };

/** Compact INR for axis ticks (₹1.2L, ₹45K). */
const tick = (v: number): string => {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  const unit = (x: number, s: string) => `${sign}₹${(Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, "")}${s}`;
  if (abs >= 1e7) return unit(abs / 1e7, "Cr");
  if (abs >= 1e5) return unit(abs / 1e5, "L");
  if (abs >= 1e3) return unit(abs / 1e3, "K");
  return `${sign}₹${Math.round(abs)}`;
};

/** Cumulative spending through the month: actual (solid), an even pace to the budget
 *  (dashed) and last month (faint). */
export function PaceChart({ thisMonth, lastMonth, budget, daysInMonth }: {
  thisMonth: number[];
  lastMonth: number[] | null;
  budget: number;
  daysInMonth: number;
}) {
  const data = Array.from({ length: daysInMonth }, (_, i) => ({
    day: i + 1,
    actual: thisMonth[i],
    ideal: budget > 0 ? (budget * (i + 1)) / daysInMonth : undefined,
    last: lastMonth?.[i],
  }));
  const names: Record<string, string> = { actual: "This month", ideal: "Even pace", last: "Last month" };
  return (
    <ResponsiveContainer width="100%" height={200}>
      <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 6 }}>
        <defs>
          <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day" axisLine={false} tickLine={false} tick={TICK} interval="preserveStartEnd" />
        <YAxis axisLine={false} tickLine={false} tick={TICK} tickFormatter={tick} width={52} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL}
          labelFormatter={(d) => `Day ${d}`}
          formatter={(v: ChartValue, name: string) => [moneyChart(v), names[name] ?? name]}
        />
        <Line dataKey="last" type="monotone" stroke="var(--faint)" strokeWidth={1.5} dot={false} connectNulls={false} />
        <Line dataKey="ideal" type="linear" stroke="var(--dim)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} />
        <Area dataKey="actual" type="monotone" stroke="var(--accent)" strokeWidth={2.5} fill="url(#paceFill)" dot={false} connectNulls={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export interface TrendSeries {
  key: string;
  name: string;
  color: string;
}

/** Spending per month, stacked by the top categories (+ Other). Clicking a bar opens that month. */
export function TrendsChart({ data, series, onPick }: {
  data: Record<string, number | string>[];
  series: TrendSeries[];
  onPick: (month: number) => void;
}) {
  const names = Object.fromEntries(series.map((s) => [s.key, s.name]));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart
        data={data}
        margin={{ top: 6, right: 6, bottom: 0, left: 6 }}
        onClick={(e) => e?.activeLabel && onPick(MONTH_SHORT.indexOf(String(e.activeLabel)) + 1)}
      >
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={TICK} />
        <YAxis axisLine={false} tickLine={false} tick={TICK} tickFormatter={tick} width={52} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL}
          cursor={{ fill: "var(--surface2)" }}
          formatter={(v: ChartValue, key: string) => [moneyChart(v), names[key] ?? key]}
        />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} stackId="spend" fill={s.color} maxBarSize={26}
            radius={i === series.length - 1 ? [4, 4, 0, 0] : undefined} style={{ cursor: "pointer" }} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Income, spending and investing per month, with the savings rate as a line on its own axis. */
export function IncomeSpendChart({ data }: { data: { label: string; income: number; spent: number; invested: number; rate: number | null }[] }) {
  const names: Record<string, string> = { income: "Income", spent: "Spent", invested: "Invested", rate: "Savings rate" };
  return (
    <ResponsiveContainer width="100%" height={220}>
      <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 6 }} barGap={2}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={TICK} />
        <YAxis yAxisId="money" axisLine={false} tickLine={false} tick={TICK} tickFormatter={tick} width={52} />
        <YAxis yAxisId="rate" orientation="right" axisLine={false} tickLine={false} tick={TICK} tickFormatter={(v) => `${v}%`} width={40} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL}
          cursor={{ fill: "var(--surface2)" }}
          formatter={(v: ChartValue, key: string) => [key === "rate" ? `${Math.round(Number(v))}%` : money(Number(v)), names[key] ?? key]}
        />
        <Bar yAxisId="money" dataKey="income" fill="var(--pos)" fillOpacity={0.35} radius={[4, 4, 0, 0]} maxBarSize={14} />
        <Bar yAxisId="money" dataKey="spent" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={14} />
        <Bar yAxisId="money" dataKey="invested" fill="var(--violet)" radius={[4, 4, 0, 0]} maxBarSize={14} />
        <Line yAxisId="rate" dataKey="rate" type="monotone" stroke="var(--warn)" strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** A small legend row: coloured swatches with names. */
export function Legend({ items }: { items: { name: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] font-semibold text-dim">
      {items.map((i) => (
        <span key={i.name} className="flex items-center gap-1.5">
          {i.dashed
            ? <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} />
            : <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} />}
          {i.name}
        </span>
      ))}
    </div>
  );
}

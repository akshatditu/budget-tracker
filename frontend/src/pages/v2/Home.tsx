import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useV2Categories, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { MONTH_NAMES } from "../../lib/format";
import MonthTab from "../../components/v2/home/MonthTab";
import YearTab from "../../components/v2/home/YearTab";

type View = "month" | "year";

/** v2 Home, the landing page: a Month tab (how this month is going, what changed, what's
 *  still due) and a Year tab (trends, savings rate, annual budgets, export). */
export default function Home() {
  const { year, month, setMonth } = useApp();
  const { data: yv } = useV2Year(year);
  const { data: categories = [] } = useV2Categories(true);
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "year" ? "year" : "month";
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  if (!yv) return null;

  const show = (v: View) => setParams(v === "year" ? { view: "year" } : {}, { replace: true });
  const seg = (value: View, text: string) => (
    <button onClick={() => show(value)} className="flex-1 rounded-[var(--radiusXs)] px-4 py-1.5 text-[13px] font-bold"
      style={view === value ? { background: "var(--surface)", color: "var(--ink)", boxShadow: "0 1px 3px rgba(0,0,0,.12)" } : { color: "var(--dim)" }}>
      {text}
    </button>
  );

  return (
    <div className="space-y-4 pb-6">
      <div className="hidden lg:block"><h1 className="text-[26px] font-extrabold tracking-tight">Home</h1></div>
      <div className="flex rounded-[var(--radiusSm)] bg-surface2 p-1 sm:w-64">{seg("month", MONTH_NAMES[month - 1])}{seg("year", String(year))}</div>
      {view === "month"
        ? <MonthTab year={year} month={month} yv={yv} byId={byId} />
        : <YearTab yv={yv} byId={byId} onPickMonth={(m) => { setMonth(m); show("month"); }} />}
    </div>
  );
}

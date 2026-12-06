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
    <button onClick={() => show(value)} aria-current={view === value ? "page" : undefined}
      className="flex min-h-10 items-center justify-center rounded-[10px] px-[22px] text-[14px] lg:text-[15px]"
      style={view === value
        ? { background: "var(--surface)", color: "var(--text)", fontWeight: 800, boxShadow: "0 1px 2px rgba(22,33,30,.12)" }
        : { color: "var(--dim)", fontWeight: 700 }}>
      {text}
    </button>
  );

  return (
    <div className="flex flex-col gap-3 pb-6 lg:gap-5">
      <nav aria-label="Home view" className="grid grid-cols-2 rounded-[14px] p-1 lg:flex lg:w-fit"
        style={{ background: "color-mix(in srgb, var(--accent) 7%, var(--surface2))" }}>
        {seg("month", MONTH_NAMES[month - 1])}{seg("year", String(year))}
      </nav>
      {view === "month"
        ? <MonthTab year={year} month={month} yv={yv} byId={byId} />
        : <YearTab yv={yv} byId={byId} onPickMonth={(m) => { setMonth(m); show("month"); }} />}
    </div>
  );
}

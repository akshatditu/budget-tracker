import { useState } from "react";
import { Link } from "react-router-dom";
import { Repeat, Trash2 } from "lucide-react";
import { useV2Income, useV2IncomeMutations } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { errorDetail } from "../../lib/api";
import { defaultTxnDate, money, MONTH_NAMES } from "../../lib/format";
import { Button, DateField, Input } from "../../components/ui";

/** v2 Income: dated amounts by source. Salary can be set up once in Recurring. */
export default function IncomeV2() {
  const { year, month } = useApp();
  const { data: income = [] } = useV2Income(year);
  const { create, remove } = useV2IncomeMutations(year);
  const [date, setDate] = useState(() => defaultTxnDate(year, month));
  const [source, setSource] = useState("Salary");
  const [amount, setAmount] = useState("");
  const total = income.reduce((a, i) => a + i.amount, 0);
  const byMonth = MONTH_NAMES.map((_, i) => income.filter((x) => Number(x.entry_date.slice(5, 7)) === i + 1)).map((list, i) => [i, list] as const).filter(([, l]) => l.length).reverse();

  const add = () =>
    Number(amount) > 0 && create.mutate({ entry_date: date, source: source.trim() || "Income", amount: Number(amount) }, { onSuccess: () => setAmount("") });

  return (
    <div className="space-y-4 pb-6">
      <div className="hidden lg:block"><h1 className="text-[26px] font-extrabold tracking-tight">{year} Income</h1></div>
      <div className="rounded-[var(--radius)] border border-line bg-surface p-4">
        <p className="text-[12px] font-bold uppercase tracking-wide text-faint">Income in {year}</p>
        <p className="num mt-1 text-[24px] font-extrabold">{money(total)}</p>
        <Link to="/dashboard/recurring" className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-bold text-accent2"><Repeat size={13} /> Set salary to repeat monthly</Link>
      </div>
      <div className="rounded-[var(--radius)] border border-line bg-surface p-4">
        <div className="grid grid-cols-2 gap-2">
          <Input placeholder="Source" value={source} maxLength={120} onChange={(e) => setSource(e.target.value)} />
          <Input placeholder="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
          <DateField value={date} onChange={setDate} min={`${year}-01-01`} max={`${year}-12-31`} />
          <Button className="justify-center" disabled={create.isPending || !(Number(amount) > 0)} onClick={add}>Add income</Button>
        </div>
        {create.error && <p className="mt-2 text-[12.5px] font-semibold text-neg">{errorDetail(create.error)}</p>}
      </div>
      {byMonth.map(([i, list]) => (
        <div key={i}>
          <p className="mb-1.5 flex justify-between px-1 text-[12px] font-extrabold uppercase tracking-wide text-faint">
            <span>{MONTH_NAMES[i]}</span><span className="num">{money(list.reduce((a, x) => a + x.amount, 0))}</span>
          </p>
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radiusSm)] border border-line bg-surface">
            {list.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-bold">{x.source}</p>
                  <p className="text-[12px] font-medium text-dim">{x.entry_date.slice(8)} {MONTH_NAMES[i].slice(0, 3)}{x.recurring ? " · recurring" : ""}</p>
                </div>
                <span className="num text-[15px] font-extrabold">{money(x.amount)}</span>
                <button aria-label="Delete income" onClick={() => remove.mutate(x.id)} className="text-faint hover:text-neg"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

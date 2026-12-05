import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, Copy, Plus, Sparkles } from "lucide-react";
import { useV2BudgetMutations, useV2Categories, useV2Month, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { errorDetail } from "../../lib/api";
import { money, MONTH_NAMES } from "../../lib/format";
import type { BudgetCategory, V2MonthRow } from "../../types/api";
import { Button, Select } from "../../components/ui";
import AmountSheet from "../../components/v2/AmountSheet";
import BudgetCard from "../../components/v2/BudgetCard";
import SavingsBadge from "../../components/v2/SavingsBadge";
import CategoryPicker from "../../components/v2/CategoryPicker";
import CategoryTile from "../../components/v2/CategoryTile";

type Draft = { category_id: number; amount: number }[];

const draftKey = (year: number, month: number) => `bt.v2draft.${year}.${month}`;
const loadDraft = (year: number, month: number): Draft | null => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(year, month)) ?? "null");
  } catch {
    return null;
  }
};

/** Not created yet: start a draft by copying a created month, or blank. */
function StartDraft({ month, onStart }: { month: number; onStart: (copyFrom: number | null) => void }) {
  const { year } = useApp();
  const { data: yv } = useV2Year(year);
  const created = (yv?.months ?? []).filter((m) => m.created).map((m) => m.month);
  const [source, setSource] = useState<number | undefined>();
  useEffect(() => {
    if (source === undefined && created.length) setSource(created.filter((m) => m < month).pop() ?? created[created.length - 1]);
  }, [created, month, source]);

  return (
    <div className="rounded-[var(--radius)] border border-line bg-surface p-5 text-center">
      <Sparkles size={28} className="mx-auto text-faint" />
      <p className="mt-2 text-[16px] font-extrabold">Plan {MONTH_NAMES[month - 1]}</p>
      <p className="mx-auto mt-1 max-w-xs text-[12.5px] font-medium text-dim">
        Set what each category gets this month. You can log spending once it's created.
      </p>
      {created.length > 0 && (
        <div className="mx-auto mt-4 flex max-w-xs gap-2">
          <Select value={source} onChange={(e) => setSource(Number(e.target.value))} aria-label="Copy from month">
            {created.map((m) => <option key={m} value={m}>{MONTH_NAMES[m - 1]}</option>)}
          </Select>
          <Button className="shrink-0" onClick={() => onStart(source ?? null)}><Copy size={15} /> Copy</Button>
        </div>
      )}
      <Button variant={created.length ? "ghost" : "primary"} className="mx-auto mt-3" onClick={() => onStart(null)}>
        Start blank
      </Button>
    </div>
  );
}

export default function MonthBudget() {
  const { year } = useApp();
  const month = Number(useParams().month);
  const { data: view } = useV2Month(year, month);
  const { data: yearView } = useV2Year(year);
  const { data: categories = [] } = useV2Categories();
  const { createMonth, setMonthAmount } = useV2BudgetMutations(year);
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState<BudgetCategory | null>(null);
  const pick = (c: BudgetCategory) => { setPicking(false); setAdding(c); };
  const addSheet = (onSave: (amount: number) => void) => adding && (
    <MonthAmountSheet category={adding} row={rowOf(adding.id)} title={`Add to ${MONTH_NAMES[month - 1]}`}
      initial={Math.ceil(rowOf(adding.id)?.recurring ?? 0)} onSave={onSave} onClose={() => setAdding(null)} />
  );

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const rowOf = (id: number): V2MonthRow | undefined => view?.rows.find((r) => r.category_id === id);

  // ---- draft (month not created yet), kept in localStorage until Create ----
  const [draft, setDraft] = useState<Draft | null>(() => loadDraft(year, month));
  useEffect(() => setDraft(loadDraft(year, month)), [year, month]);
  useEffect(() => {
    if (draft) localStorage.setItem(draftKey(year, month), JSON.stringify(draft));
  }, [draft, year, month]);
  const [copyFrom, setCopyFrom] = useState<number | null | undefined>(undefined);
  const { data: source } = useV2Month(year, copyFrom ?? 0, !!copyFrom);
  useEffect(() => {
    if (copyFrom === undefined || !view || (copyFrom && !source)) return;
    const base: Draft = copyFrom
      ? source!.rows.filter((r) => r.amount != null && byId.has(r.category_id)).map((r) => ({ category_id: r.category_id, amount: r.amount! }))
      : [];
    // Recurring payments due this month always get at least their amount.
    for (const r of view.rows) {
      if (r.recurring <= 0 || !byId.has(r.category_id)) continue;
      const d = base.find((x) => x.category_id === r.category_id);
      if (d) d.amount = Math.max(d.amount, Math.ceil(r.recurring));
      else base.push({ category_id: r.category_id, amount: Math.ceil(r.recurring) });
    }
    setDraft(base);
    setCopyFrom(undefined);
  }, [copyFrom, source, byId, view]);

  const create = () =>
    createMonth.mutate(
      { month, rows: draft ?? [] },
      { onSuccess: () => { localStorage.removeItem(draftKey(year, month)); setDraft(null); } }
    );

  if (!view) return null;
  const title = `${MONTH_NAMES[month - 1]} ${year}`;
  const header = (
    <div className="flex items-center gap-2">
      <Link to="/dashboard/budget" className="grid h-8 w-8 place-items-center rounded-full bg-surface2 text-dim"><ChevronLeft size={17} /></Link>
      <h2 className="text-[18px] font-extrabold tracking-tight">{title}</h2>
    </div>
  );

  // ---------------- created month: edit in place ----------------
  if (view.created) {
    const budgeted = view.rows.filter((r) => r.amount != null && byId.has(r.category_id));
    const unplanned = view.rows.filter((r) => r.amount == null && r.spent > 0 && byId.has(r.category_id));
    const total = budgeted.filter((r) => !byId.get(r.category_id)!.is_investment).reduce((a, r) => a + r.amount!, 0);
    const spent = view.rows.filter((r) => byId.get(r.category_id) && !byId.get(r.category_id)!.is_investment).reduce((a, r) => a + r.spent, 0);
    const isSaving = (id: number) => !!byId.get(id)?.is_investment;
    const savingsPlan = budgeted.filter((r) => isSaving(r.category_id)).reduce((a, r) => a + r.amount!, 0);
    const saved = view.rows.filter((r) => isSaving(r.category_id)).reduce((a, r) => a + r.spent, 0);
    const hasSavings = categories.some((c) => c.is_investment);
    const notIn = categories.filter((c) => !budgeted.some((r) => r.category_id === c.id));
    const save = (categoryId: number, amount: number | null) => setMonthAmount.mutate({ month, categoryId, amount });
    return (
      <div className="space-y-3 pb-6">
        {header}
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
          <IncomeCard month={month} income={yearView?.months[month - 1]?.income ?? 0} spent={spent} invested={saved} />
          <div className={`${hasSavings ? "" : "col-span-2 md:col-span-2"} rounded-[var(--radius)] border border-line bg-surface p-4`}>
            <p className="flex h-6 items-center text-[12px] font-bold uppercase tracking-wide text-faint">Spent of budget</p>
            <p className="num mt-1 text-[20px] font-extrabold sm:text-[24px]">{money(spent)}</p>
            <p className="num text-[13px] font-bold text-dim">of {money(total)}</p>
          </div>
          {hasSavings && (
            <div className="rounded-[var(--radius)] border border-line bg-surface p-4">
              <div className="flex h-6 items-center justify-between gap-2">
                <p className="text-[12px] font-bold uppercase tracking-wide text-faint">Saved of plan</p>
                <SavingsBadge />
              </div>
              <p className="num mt-1 text-[20px] font-extrabold text-pos sm:text-[24px]">{money(saved)}</p>
              <p className="num text-[13px] font-bold text-dim">of {money(savingsPlan)}</p>
            </div>
          )}
        </div>
        <div className="grid gap-2.5 md:grid-cols-2">
          {budgeted.map((r) => (
            <MonthCard key={r.category_id} category={byId.get(r.category_id)!} row={r} amount={r.amount!}
              onSave={(a) => a !== r.amount && save(r.category_id, a)} onRemove={() => save(r.category_id, null)} />
          ))}
        </div>
        {unplanned.length > 0 && (
          <div className="rounded-[var(--radiusSm)] border border-dashed border-line p-3.5">
            <p className="text-[12px] font-extrabold uppercase tracking-wide text-warn">Unplanned</p>
            {unplanned.map((r) => {
              const c = byId.get(r.category_id)!;
              return (
                <div key={r.category_id} className="mt-2.5 flex items-center gap-3">
                  <CategoryTile icon={c.icon} color={c.color} size={32} />
                  <span className="flex-1 text-[13.5px] font-bold">{c.name}</span>
                  <span className="num text-[13px] font-bold text-neg">{money(r.spent)}</span>
                  <Button variant="outline" className="!px-2.5 !py-1 text-[12px]" onClick={() => save(c.id, Math.ceil(r.spent))}>Budget it</Button>
                </div>
              );
            })}
          </div>
        )}
        <Button variant="outline" className="w-full justify-center" onClick={() => setPicking(true)}><Plus size={15} /> Add category</Button>
        {setMonthAmount.error && <p className="text-[12.5px] font-semibold text-neg">{errorDetail(setMonthAmount.error)}</p>}
        {picking && <CategoryPicker categories={notIn} onClose={() => setPicking(false)} onPick={pick} />}
        {addSheet((a) => save(adding!.id, a))}
      </div>
    );
  }

  // ---------------- not created: start or edit the draft ----------------
  if (!draft) return <div className="space-y-3">{header}<StartDraft month={month} onStart={setCopyFrom} /></div>;

  const total = draft.filter((d) => !byId.get(d.category_id)?.is_investment).reduce((a, d) => a + d.amount, 0);
  const notIn = categories.filter((c) => !draft.some((d) => d.category_id === c.id));
  const setAmount = (id: number, amount: number) => setDraft((d) => d!.map((x) => (x.category_id === id ? { ...x, amount } : x)));
  const add = (id: number, amount: number) => setDraft((d) => [...d!, { category_id: id, amount }]);

  return (
    <div className="space-y-3 pb-28">
      {header}
      <p className="text-[12.5px] font-medium text-dim">Draft. Adjust the amounts, add or remove categories, then create the month.</p>
      <div className="grid gap-2.5 md:grid-cols-2">
        {draft.map((d) => {
          const c = byId.get(d.category_id);
          return c && (
            <MonthCard key={d.category_id} category={c} row={rowOf(c.id)} amount={d.amount}
              onSave={(a) => setAmount(c.id, a)}
              onRemove={() => setDraft((x) => x!.filter((y) => y.category_id !== c.id))} />
          );
        })}
      </div>
      <Button variant="outline" className="w-full justify-center" onClick={() => setPicking(true)}><Plus size={15} /> Add category</Button>
      <button className="w-full text-center text-[12.5px] font-bold text-dim underline" onClick={() => { localStorage.removeItem(draftKey(year, month)); setDraft(null); }}>
        Discard draft
      </button>
      <div className="fixed inset-x-0 bottom-[84px] z-20 px-4 lg:static lg:px-0">
        <div className="mx-auto flex max-w-xl items-center gap-3 rounded-[var(--radius)] border border-line bg-surface px-4 py-3 shadow-[var(--shadow)]">
          <div className="flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-faint">Month budget</p>
            <p className="num text-[18px] font-extrabold">{money(total)}</p>
          </div>
          <Button disabled={createMonth.isPending} onClick={create}>
            {createMonth.isPending ? "Creating…" : `Create ${MONTH_NAMES[month - 1]}`}
          </Button>
        </div>
        {createMonth.error && <p className="mx-auto mt-1 max-w-xl text-[12.5px] font-semibold text-neg">{errorDetail(createMonth.error)}</p>}
      </div>
      {picking && <CategoryPicker categories={notIn} onClose={() => setPicking(false)} onPick={pick} />}
      {addSheet((a) => add(adding!.id, a))}
    </div>
  );
}

/** Where this month's income went: spent, invested, and what's left over (carried
 *  forward). Saved = invested + left over. */
function IncomeCard({ month, income, spent, invested }: { month: number; income: number; spent: number; invested: number }) {
  const left = income - spent - invested;
  const total = Math.max(income, spent + invested) || 1;
  const parts = [
    { label: "Spent", value: spent, color: "var(--warn)" },
    { label: "Invested", value: invested, color: "var(--pos)" },
    { label: left < 0 ? "Over income" : "Left over", value: Math.abs(left), color: left < 0 ? "var(--neg)" : "color-mix(in srgb, var(--pos) 35%, transparent)" },
  ];
  return (
    <div className="col-span-2 rounded-[var(--radius)] border border-line bg-surface p-4 md:col-span-1">
      <p className="flex h-6 items-center text-[12px] font-bold uppercase tracking-wide text-faint">Income</p>
      {income > 0 || spent + invested > 0 ? (
        <>
          <p className="num mt-1 text-[20px] font-extrabold sm:text-[24px]">{money(income)}</p>
          <div className="mt-2 flex h-2 gap-[2px] overflow-hidden rounded-full bg-surface2">
            {parts.filter((x) => x.value > 0).map((x) => (
              <span key={x.label} style={{ width: `${(x.value / total) * 100}%`, background: x.color }} />
            ))}
          </div>
          <div className="mt-2 space-y-0.5">
            {parts.map((x) => (
              <p key={x.label} className="flex items-center gap-1.5 text-[12px] font-semibold text-dim">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.color }} />
                <span className="flex-1">{x.label}</span>
                <span className="num font-bold text-ink">{money(x.value)}</span>
              </p>
            ))}
          </div>
          {left >= 0 && income > 0 && (
            <p className="mt-1.5 text-[12px] font-bold text-pos">Saved {money(invested + left)} · {Math.round(((invested + left) / income) * 100)}% of income</p>
          )}
        </>
      ) : (
        <p className="mt-1 text-[12.5px] font-medium text-dim">
          No income logged for {MONTH_NAMES[month - 1]}. <Link to="/dashboard/income" className="font-bold underline">Add income</Link>
        </p>
      )}
    </div>
  );
}

/** Notes for a category in a month: what's left of its annual amount (for a given
 *  month amount) and the recurring payments it includes. */
function monthNotes(row: V2MonthRow | undefined) {
  const spent = row?.spent ?? 0;
  const annual = (a: number) => {
    if (row?.annual == null) return null;
    if (row.slider_max == null) return `${money(row.pool)} left of ${money(row.annual)} this year`;
    const left = row.slider_max - Math.max(a, spent);
    return left < 0 ? `${money(-left)} over the year's ${money(row.annual)}` : `${money(left)} left of ${money(row.annual)} this year`;
  };
  const recurring = row?.recurring ? `Includes ${row.recurring_names.join(", ")} (${money(row.recurring)})` : null;
  return { annual, recurring, join: (a: number) => [annual(a), recurring].filter(Boolean).join(" · ") };
}

/** The month amount editor (modal on desktop, drawer on mobile). */
function MonthAmountSheet({ category, row, title, initial, onSave, onRemove, onClose }: {
  category: BudgetCategory; row: V2MonthRow | undefined; title: string; initial: number;
  onSave: (amount: number) => void; onRemove?: () => void; onClose: () => void;
}) {
  const notes = monthNotes(row);
  return (
    <AmountSheet
      category={category}
      title={title}
      initial={initial}
      cap={row?.slider_max}
      hint={(a) => notes.join(a) || "Not in the annual budget."}
      onSave={onSave}
      onRemove={onRemove}
      onClose={onClose}
    />
  );
}

/** One category in a month: a card that opens the amount editor, with a delete button. */
function MonthCard({ category, row, amount, onSave, onRemove }: {
  category: BudgetCategory; row: V2MonthRow | undefined; amount: number;
  onSave: (amount: number) => void; onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const note = monthNotes(row).join(amount) || null;
  return (
    <>
      <BudgetCard category={category} amount={amount} spent={row?.spent ?? 0} note={note} onEdit={() => setEditing(true)} onRemove={onRemove} />
      {editing && (
        <MonthAmountSheet category={category} row={row} title="Month budget" initial={amount}
          onSave={onSave} onRemove={onRemove} onClose={() => setEditing(false)} />
      )}
    </>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, Mic, Sparkles } from "lucide-react";
import { useSuggestCategory, useV2BudgetMutations, useV2Categories, useV2EntryMutations, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { errorDetail } from "../../lib/api";
import { defaultTxnDate, money, MONTH_NAMES } from "../../lib/format";
import type { V2Entry, VoiceDraft } from "../../types/api";
import { Button, DateField, Input, Sheet } from "../ui";
import CategoryField from "./CategoryField";
import CategoryPicker from "./CategoryPicker";
import CategoryTile from "./CategoryTile";

/** What voice entry adds to the sheet: the prefill, which of N drafts this is, and what was heard. */
export interface VoiceStep {
  draft: VoiceDraft;
  index: number;
  total: number;
  transcript: string;
  warnings: string[];
  onSkip: () => void;
  /** Close the sheet and drop the remaining drafts. */
  onCancel: () => void;
}

/** Log (or edit) a v2 entry. Months must be created before logging; a category with no
 *  budget that month is allowed, and the sheet then offers to budget it in one tap.
 *  With `voice`, the form starts prefilled from a spoken draft for the user to confirm.
 *  With `onVoice`, a new entry also offers "Speak to log your expenses" below the form. */
export default function EntrySheet({ entry, voice, onClose, onVoice }: { entry?: V2Entry; voice?: VoiceStep; onClose: () => void; onVoice?: () => void }) {
  const { year, month } = useApp();
  const { data: categories = [] } = useV2Categories();
  const { data: yv } = useV2Year(year);
  const { create, update, remove } = useV2EntryMutations(year);
  const { setMonthAmount } = useV2BudgetMutations(year);

  const prefill = entry ?? voice?.draft;
  const [amount, setAmount] = useState(prefill ? String(prefill.amount) : "");
  const [picked, setPicked] = useState<number | null>(prefill?.category_id ?? null);
  const [picking, setPicking] = useState(false);
  // New spending defaults to "Others" (else the first category) until one is picked.
  const fallback = categories.find((c) => c.name.toLowerCase() === "others") ?? categories[0];
  const categoryId = picked ?? fallback?.id ?? null;
  const category = categories.find((c) => c.id === categoryId);
  const [date, setDate] = useState(prefill?.entry_date ?? defaultTxnDate(year, month));
  const [note, setNote] = useState(prefill?.note ?? "");
  const [unplanned, setUnplanned] = useState<{ categoryId: number; month: number; amount: number } | null>(null);
  // While it's filed under Others, offer the category this note usually goes to.
  const inOthers = category?.name.toLowerCase() === "others";
  const [debounced, setDebounced] = useState(note);
  useEffect(() => { const t = setTimeout(() => setDebounced(note), 400); return () => clearTimeout(t); }, [note]);
  const { data: hint } = useSuggestCategory(debounced, inOthers);
  const suggested = inOthers && hint?.category_id ? categories.find((c) => c.id === hint.category_id) : undefined;

  const m = Number(date.slice(5, 7));
  const monthOpen = yv?.months.find((x) => x.month === m)?.created ?? false;
  const busy = create.isPending || update.isPending || remove.isPending;
  const error = create.error || update.error || remove.error || setMonthAmount.error;

  const save = () => {
    if (!categoryId || !Number(amount)) return;
    const body = { category_id: categoryId, entry_date: date, amount: Number(amount), note: note.trim() || null };
    const after = (e: V2Entry) => (e.unplanned ? setUnplanned({ categoryId: e.category_id, month: m, amount: e.amount }) : onClose());
    if (entry) update.mutate({ id: entry.id, ...body }, { onSuccess: after });
    else create.mutate(body, { onSuccess: after });
  };

  if (unplanned) {
    const c = categories.find((x) => x.id === unplanned.categoryId);
    return (
      <Sheet open onClose={onClose} title="Saved as unplanned">
        <div className="mt-3 flex items-center gap-3">
          {c && <CategoryTile icon={c.icon} color={c.color} size={42} />}
          <p className="text-[13.5px] font-medium text-dim">
            <b className="text-ink">{c?.name}</b> has no budget in {MONTH_NAMES[unplanned.month - 1]}. Add {money(unplanned.amount)} to it?
          </p>
        </div>
        {error && <p className="mt-3 text-[12.5px] font-semibold text-neg">{errorDetail(error)}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Leave it</Button>
          <Button
            disabled={setMonthAmount.isPending}
            onClick={() => setMonthAmount.mutate({ month: unplanned.month, categoryId: unplanned.categoryId, amount: Math.ceil(unplanned.amount) }, { onSuccess: onClose })}
          >
            Add to budget
          </Button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={voice?.onCancel ?? onClose} title={entry ? "Edit spending" : voice && voice.total > 1 ? `Add spending · ${voice.index + 1} of ${voice.total}` : "Add spending"}>
      {voice && (
        <div className="mt-1 space-y-1">
          <p className="text-[12.5px] font-medium italic text-dim">“{voice.transcript}”</p>
          {voice.warnings.map((w) => (
            <p key={w} className="text-[12px] font-semibold text-neg">{w}</p>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-baseline justify-center gap-1 py-2">
        <span className="text-[26px] font-extrabold text-faint">₹</span>
        <input
          autoFocus={!prefill}
          inputMode="decimal"
          aria-label="Amount"
          placeholder="0"
          className="num w-[60%] bg-transparent text-center text-[40px] font-extrabold outline-none"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
        />
      </div>

      {category ? (
        <CategoryField category={category} onClick={() => setPicking(true)} />
      ) : (
        <p className="py-3 text-center text-[12.5px] font-medium text-dim">
          Add categories first in the <Link className="font-bold underline" to="/dashboard/categories" onClick={onClose}>Categories</Link> tab.
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <DateField value={date} onChange={setDate} min={`${year}-01-01`} max={`${year}-12-31`} />
        <Input placeholder="Note" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} />
      </div>
      {suggested && (
        <button onClick={() => setPicked(suggested.id)} className="mt-2 flex w-full items-center gap-2 rounded-[var(--radiusSm)] bg-surface2 px-3 py-2 text-left text-[12.5px] font-semibold text-dim hover:text-ink">
          <Sparkles size={14} className="shrink-0 text-[var(--accent2)]" />
          <span className="flex-1">You usually file "{note.trim()}" under <b className="text-ink">{suggested.name}</b></span>
          <span className="font-bold text-[var(--accent2)]">Use it</span>
        </button>
      )}

      {yv && !monthOpen && (
        <div className="mt-3 flex items-center gap-3 rounded-[var(--radiusSm)] border border-line bg-surface2 px-3.5 py-3">
          <CalendarPlus size={20} className="shrink-0 text-dim" />
          <p className="flex-1 text-[12.5px] font-medium text-dim">Plan {MONTH_NAMES[m - 1]} before logging spending in it.</p>
          <Link to={`/dashboard/budget/${m}`} onClick={onClose} className="pill-accent shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold">
            Plan {MONTH_NAMES[m - 1].slice(0, 3)}
          </Link>
        </div>
      )}

      {error && <p className="mt-3 text-[12.5px] font-semibold text-neg">{errorDetail(error)}</p>}
      <div className="mt-5 flex items-center gap-2">
        {entry && <Button variant="danger" disabled={busy} onClick={() => remove.mutate(entry.id, { onSuccess: onClose })}>Delete</Button>}
        {voice && <Button variant="ghost" disabled={busy} onClick={voice.onSkip}>Skip</Button>}
        <Button className="flex-1 justify-center !py-3 text-[15px]" disabled={busy || !monthOpen || !categoryId || !Number(amount)} onClick={save}>
          {entry ? "Save" : "Add"}
        </Button>
      </div>
      {onVoice && !entry && !voice && (
        <>
          <div className="my-4 flex items-center gap-3 text-[11.5px] font-bold uppercase tracking-wide text-faint">
            <span className="h-px flex-1" style={{ background: "var(--border)" }} />
            or
            <span className="h-px flex-1" style={{ background: "var(--border)" }} />
          </div>
          <Button variant="outline" className="w-full justify-center !py-3 text-[14px]" onClick={onVoice}>
            <Mic size={17} style={{ color: "var(--accent)" }} /> Speak to log your expenses
          </Button>
        </>
      )}
      {picking && (
        <CategoryPicker
          title="Pick a category"
          categories={categories}
          selectedId={categoryId}
          onPick={(c) => { setPicked(c.id); setPicking(false); }}
          onClose={() => setPicking(false)}
        />
      )}
    </Sheet>
  );
}

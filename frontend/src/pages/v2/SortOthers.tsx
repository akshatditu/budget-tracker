import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Sparkles } from "lucide-react";
import { useV2Categories, useV2EntryMutations, useV2Others } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_SHORT } from "../../lib/format";
import { Button, Select } from "../../components/ui";

/** Sort the year's "Others": each entry with a suggested category (from where you filed
 *  the same note before, or from AI). Nothing moves until you pick or accept it. */
export default function SortOthers() {
  const { year } = useApp();
  const { data: entries, isLoading } = useV2Others(year);
  const { data: categories = [] } = useV2Categories();
  const { update } = useV2EntryMutations(year);
  const [choice, setChoice] = useState<Record<number, number>>({});
  const [moved, setMoved] = useState<Set<number>>(new Set());
  const targets = useMemo(() => categories.filter((c) => !c.is_investment && c.name.toLowerCase() !== "others"), [categories]);
  const name = (id: number | null | undefined) => categories.find((c) => c.id === id)?.name;

  const rows = (entries ?? []).filter((e) => !moved.has(e.id));
  const pick = (id: number, fallback: number | null) => choice[id] ?? fallback ?? null;
  const ready = rows.filter((e) => pick(e.id, e.category_id) != null);
  const total = rows.reduce((a, e) => a + e.amount, 0);
  const move = (ids: number[]) =>
    ids.forEach((id) => {
      const e = rows.find((r) => r.id === id)!;
      update.mutate({ id, category_id: pick(id, e.category_id)! }, { onSuccess: () => setMoved((s) => new Set(s).add(id)) });
    });
  const fmt = (iso: string) => `${Number(iso.slice(8))} ${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]}`;

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="hidden text-[26px] font-extrabold tracking-tight lg:block">Sort your Others</h1>
        <p className="text-[13.5px] text-dim">
          Spending in Others can't tell you much. Each entry below has a suggested category where one fits:
          from where you filed the same note before, or <Sparkles size={13} className="inline text-[var(--accent2)]" /> from AI reading the note. Nothing moves until you say so.
        </p>
      </div>

      {isLoading && <p className="text-[14px] text-dim">Reading your notes…</p>}
      {entries && rows.length === 0 && (
        <p className="flex items-center gap-2 text-[14px] text-dim"><Check size={16} className="text-[var(--accent2)]" /> Nothing left in Others for {year}.</p>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-line bg-surface p-4">
          <p className="text-[14px] text-dim">
            <strong className="num text-ink">{rows.length}</strong> entries, <strong className="num text-ink">{money(total)}</strong> in Others ·{" "}
            {ready.length} with a category picked
          </p>
          <Button disabled={ready.length === 0 || update.isPending} onClick={() => move(ready.map((e) => e.id))}>
            Move {ready.length} {ready.length === 1 ? "entry" : "entries"}
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radiusSm)] border border-line bg-surface">
          {rows.map((e) => {
            const sel = pick(e.id, e.category_id);
            const fromHint = choice[e.id] == null && e.category_id != null;
            return (
              <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3">
                <div className="min-w-0 flex-[1_1_180px]">
                  <p className="truncate text-[14px] font-bold">{e.note || <span className="font-medium text-faint">No note</span>}</p>
                  <p className="text-[12px] font-medium text-dim">
                    {fmt(e.entry_date)}
                    {fromHint && <> · {e.source === "ai" ? <><Sparkles size={11} className="inline" /> AI suggests {name(e.category_id)}</> : <>you filed this under {name(e.category_id)} before</>}</>}
                  </p>
                </div>
                <span className="num w-24 text-right text-[15px] font-extrabold">{money(e.amount)}</span>
                <Select aria-label={`Category for ${e.note || "entry"}`} value={sel ?? ""} className="!w-44 !py-2 text-[14px]"
                  onChange={(ev) => setChoice((c) => ({ ...c, [e.id]: Number(ev.target.value) }))}>
                  <option value="" disabled>Pick a category</option>
                  {targets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
                <Button variant="outline" disabled={sel == null || update.isPending} onClick={() => move([e.id])}>Move</Button>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[12.5px] text-faint">Moved entries count in their new category straight away. <Link to="/dashboard/activity" className="font-bold underline">Activity</Link> shows them by day.</p>
    </div>
  );
}

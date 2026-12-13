import { useMemo, useState } from "react";
import { Receipt, Search, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useV2Categories, useV2Entries } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import type { V2Entry } from "../../types/api";
import { EmptyState, Input, Select } from "../../components/ui";
import CategoryTile from "../../components/v2/CategoryTile";
import EntrySheet from "../../components/v2/EntrySheet";

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** The selected month's spending, newest first, grouped by day with each day's total.
 *  Search matches the note, category or amount; the category filter narrows the list. */
export default function Activity() {
  const { year, month } = useApp();
  const { data: all = [] } = useV2Entries(year, month);
  const { data: categories = [] } = useV2Categories(true);
  // ?category=<id> (from Home's category rows) narrows the list to one category.
  const [params, setParams] = useSearchParams();
  const only = Number(params.get("category")) || null;
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<V2Entry | null>(null);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const entries = useMemo(() => {
    const term = q.trim().toLowerCase();
    return all.filter((e) => {
      if (only && e.category_id !== only) return false;
      if (!term) return true;
      const name = byId.get(e.category_id)?.name ?? "";
      return [e.note ?? "", name, String(Math.round(e.amount))].some((t) => t.toLowerCase().includes(term));
    });
  }, [all, only, q, byId]);
  // Totals keep savings apart from spending, like everywhere else.
  const sums = (list: V2Entry[]) => {
    let spent = 0, saved = 0;
    for (const e of list) {
      if (byId.get(e.category_id)?.is_investment) saved += e.amount;
      else spent += e.amount;
    }
    return { spent, saved };
  };
  const sumText = (list: V2Entry[]) => {
    const { spent, saved } = sums(list);
    return `${money(spent)}${saved > 0 ? ` · ${money(saved)} saved` : ""}`;
  };
  const used = useMemo(() => categories.filter((c) => all.some((e) => e.category_id === c.id)), [categories, all]);
  const filtered = only ? byId.get(only) : undefined;
  const days = useMemo(() => {
    const out = new Map<string, V2Entry[]>();
    entries.forEach((e) => out.set(e.entry_date, [...(out.get(e.entry_date) ?? []), e]));
    return [...out];
  }, [entries]);

  return (
    <div className="space-y-4 pb-6">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">{MONTH_NAMES[month - 1]} activity</h1>
      </div>
      {all.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-[1_1_220px]">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <Input aria-label="Search activity" placeholder="Search notes, categories, amounts" value={q} onChange={(e) => setQ(e.target.value)} className="!pl-9" />
          </label>
          <Select aria-label="Category" value={only ?? ""} className="flex-[0_1_200px]"
            onChange={(e) => setParams(e.target.value ? { category: e.target.value } : {}, { replace: true })}>
            <option value="">All categories</option>
            {used.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
      )}
      {all.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-1 text-[13px] text-dim">
          <span>
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
            {filtered ? ` in ${filtered.name}` : ""}{q.trim() ? ` matching "${q.trim()}"` : ""}
          </span>
          <span className="flex items-center gap-2">
            <strong className="num text-ink">{sumText(entries)}</strong>
            {(filtered || q) && (
              <button onClick={() => { setQ(""); setParams({}, { replace: true }); }} className="pill-muted flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold">
                Clear <X size={12} />
              </button>
            )}
          </span>
        </div>
      )}
      {filtered?.name.toLowerCase() === "others" && entries.length > 0 && (
        <Link to="/dashboard/sort-others" className="block px-1 text-[13px] font-bold text-[var(--accent2)]">Sort these into real categories →</Link>
      )}
      {all.length === 0 && <EmptyState icon={Receipt} title={`Nothing logged in ${MONTH_NAMES[month - 1]}`} hint="Tap + to add spending." />}
      {all.length > 0 && entries.length === 0 && <p className="px-1 py-6 text-center text-[14px] text-dim">Nothing matches.</p>}
      {days.map(([day, list]) => (
        <div key={day}>
          <p className="mb-1.5 flex justify-between px-1 text-[12px] font-extrabold uppercase tracking-wide text-faint">
            <span>{dayLabel(day)}</span><span className="num">{sumText(list)}</span>
          </p>
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radiusSm)] border border-line bg-surface">
            {list.map((e) => {
              const c = byId.get(e.category_id);
              return (
                <button key={e.id} onClick={() => setEditing(e)} className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-surface2">
                  {c && <CategoryTile icon={c.icon} color={c.color} size={36} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold">{c?.name ?? "Category"}</p>
                    <p className="truncate text-[12px] font-medium text-dim">
                      {e.unplanned && <span className="font-bold text-warn">Unplanned{e.note ? " · " : ""}</span>}
                      {e.note}
                    </p>
                  </div>
                  <span className="num text-[15px] font-extrabold">{money(e.amount)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {editing && <EntrySheet entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

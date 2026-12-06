import { useMemo, useState } from "react";
import { Receipt, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useV2Categories, useV2Entries } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import type { V2Entry } from "../../types/api";
import { EmptyState } from "../../components/ui";
import CategoryTile from "../../components/v2/CategoryTile";
import EntrySheet from "../../components/v2/EntrySheet";

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** The selected month's spending, newest first, grouped by day. Tap to edit. */
export default function Activity() {
  const { year, month } = useApp();
  const { data: all = [] } = useV2Entries(year, month);
  const { data: categories = [] } = useV2Categories(true);
  // ?category=<id> (from Home's category rows) narrows the list to one category.
  const [params, setParams] = useSearchParams();
  const only = Number(params.get("category")) || null;
  const entries = useMemo(() => (only ? all.filter((e) => e.category_id === only) : all), [all, only]);
  const [editing, setEditing] = useState<V2Entry | null>(null);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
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
      {filtered && (
        <button onClick={() => setParams({}, { replace: true })} className="pill-muted flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-bold">
          Only {filtered.name} · {money(entries.reduce((a, e) => a + e.amount, 0))} <X size={13} />
        </button>
      )}
      {entries.length === 0 && <EmptyState icon={Receipt} title={`Nothing logged in ${MONTH_NAMES[month - 1]}`} hint="Tap + to add spending." />}
      {days.map(([day, list]) => (
        <div key={day}>
          <p className="mb-1.5 px-1 text-[12px] font-extrabold uppercase tracking-wide text-faint">{dayLabel(day)}</p>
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

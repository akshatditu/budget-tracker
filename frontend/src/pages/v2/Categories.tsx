import { useState } from "react";
import { Plus } from "lucide-react";
import { useV2CategoryMutations, useV2Categories } from "../../api/hooks";
import { errorDetail } from "../../lib/api";
import { STARTER_CATEGORIES } from "../../lib/v2/starters";
import type { BudgetCategory } from "../../types/api";
import { Button } from "../../components/ui";
import CategorySheet from "../../components/v2/CategorySheet";
import CategoryTile from "../../components/v2/CategoryTile";

/** First run: tick the suggested categories to start with. */
function Starters() {
  const { create } = useV2CategoryMutations();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(STARTER_CATEGORIES.map((c) => c.name)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (name: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const c of STARTER_CATEGORIES.filter((c) => picked.has(c.name))) await create.mutateAsync(c);
    } catch (e) {
      setError(errorDetail(e) ?? "Could not add categories");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-[var(--radius)] border border-line bg-surface p-4">
      <p className="text-[15px] font-extrabold">Start with these?</p>
      <p className="mt-0.5 text-[12.5px] font-medium text-dim">Untick what you don't need. You can edit or add more anytime.</p>
      <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {STARTER_CATEGORIES.map((c) => (
          <label key={c.name} className="flex cursor-pointer items-center gap-3 rounded-[var(--radiusSm)] px-1.5 py-1.5 hover:bg-surface2">
            <input type="checkbox" checked={picked.has(c.name)} onChange={() => toggle(c.name)} />
            <CategoryTile icon={c.icon} color={c.color} size={34} />
            <span className="flex-1 text-[13.5px] font-bold">{c.name}</span>
            <span className="text-[11.5px] font-semibold capitalize text-faint">{c.mode}</span>
          </label>
        ))}
      </div>
      {error && <p className="mt-2 text-[12.5px] font-semibold text-neg">{error}</p>}
      <Button className="mt-3 w-full justify-center" disabled={busy || picked.size === 0} onClick={add}>
        {busy ? "Adding…" : `Add ${picked.size} categories`}
      </Button>
    </div>
  );
}

export default function Categories() {
  const { data: categories, isLoading } = useV2Categories();
  const [editing, setEditing] = useState<BudgetCategory | "new" | null>(null);

  return (
    <div className="space-y-4">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">Categories</h1>
        <p className="text-sm text-muted">What you budget for. Each one is monthly or yearly.</p>
      </div>

      {!isLoading && categories?.length === 0 && <Starters />}

      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
        {categories?.map((c) => (
          <button
            key={c.id}
            onClick={() => setEditing(c)}
            className="flex flex-col items-center gap-2 rounded-[var(--radius)] border border-line bg-surface px-2 pb-3 pt-4 text-center transition hover:border-[var(--accent)]"
          >
            <CategoryTile icon={c.icon} color={c.color} size={46} />
            <span className="line-clamp-2 text-[12.5px] font-bold leading-tight">{c.name}</span>
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-faint">
              {c.is_investment ? "Savings" : c.mode}
            </span>
          </button>
        ))}
        <button
          onClick={() => setEditing("new")}
          className="flex min-h-[124px] flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-line text-dim transition hover:border-[var(--accent)] hover:text-ink"
        >
          <Plus size={22} />
          <span className="text-[12.5px] font-bold">New</span>
        </button>
      </div>

      {editing && <CategorySheet category={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

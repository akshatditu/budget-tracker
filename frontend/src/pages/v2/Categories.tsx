import { useState } from "react";
import { Plus, TrendingUp } from "lucide-react";
import { useV2Categories } from "../../api/hooks";
import type { BudgetCategory } from "../../types/api";
import CategorySheet from "../../components/v2/CategorySheet";
import CategoryTile from "../../components/v2/CategoryTile";

export default function Categories() {
  const { data: categories } = useV2Categories();
  const [editing, setEditing] = useState<BudgetCategory | "new" | null>(null);

  return (
    <div className="space-y-4">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">Categories</h1>
        <p className="text-sm text-muted">What you budget for. Add them to the annual budget or to any month.</p>
      </div>

      <div className="grid auto-rows-fr grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
        {categories?.map((c) => (
          <button
            key={c.id}
            onClick={() => setEditing(c)}
            className="relative flex flex-col items-center gap-2 rounded-[var(--radius)] border border-line bg-surface px-2 pb-3 pt-4 text-center transition hover:border-[var(--accent)]"
          >
            <CategoryTile icon={c.icon} color={c.color} size={46} />
            <span className="line-clamp-2 text-[12.5px] font-bold leading-tight">{c.name}</span>
            {c.is_investment && (
              <span className="group absolute right-2 top-2" aria-label="Savings category">
                <span className="grid h-6 w-6 place-items-center rounded-full pill-pos"><TrendingUp size={13} strokeWidth={2.5} /></span>
                <span role="tooltip" className="pointer-events-none absolute right-0 top-7 z-10 hidden whitespace-nowrap rounded-[var(--radiusXs)] px-2 py-1 text-[11px] font-semibold shadow-[var(--shadow)] group-hover:block"
                  style={{ background: "var(--text)", color: "var(--surface)" }}>
                  Savings category: counted as money kept, not spent
                </span>
              </span>
            )}
          </button>
        ))}
        <button
          onClick={() => setEditing("new")}
          className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-line text-dim transition hover:border-[var(--accent)] hover:text-ink"
        >
          <Plus size={22} />
          <span className="text-[12.5px] font-bold">New</span>
        </button>
      </div>

      {editing && <CategorySheet category={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

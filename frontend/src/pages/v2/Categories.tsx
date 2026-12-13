import { useState } from "react";
import { Plus } from "lucide-react";
import { useV2Categories } from "../../api/hooks";
import type { BudgetCategory } from "../../types/api";
import CategorySheet from "../../components/v2/CategorySheet";
import CategoryTile from "../../components/v2/CategoryTile";
import SavingsBadge from "../../components/v2/SavingsBadge";

export default function Categories() {
  const { data: categories } = useV2Categories();
  const [editing, setEditing] = useState<BudgetCategory | "new" | null>(null);

  return (
    <div className="space-y-4">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">Categories</h1>
        <p className="text-sm text-muted">What you budget for. Add them to the annual budget or to any month.</p>
      </div>

      {/* Savings goals get their own section, apart from what you spend on. */}
      {[
        { title: "Spending", list: categories?.filter((c) => !c.is_investment) ?? [], add: true },
        { title: "Savings goals", list: categories?.filter((c) => c.is_investment) ?? [], add: false },
      ].filter((g) => g.add || g.list.length > 0).map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="px-1 text-[12px] font-extrabold uppercase tracking-wide text-faint">{g.title}</h2>
          <div className="grid auto-rows-fr grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
            {g.list.map((c) => (
              <button
                key={c.id}
                onClick={() => setEditing(c)}
                className="relative flex flex-col items-center gap-2 rounded-[var(--radius)] border border-line bg-surface px-2 pb-3 pt-4 text-center transition hover:border-[var(--accent)]"
              >
                <CategoryTile icon={c.icon} color={c.color} size={46} />
                <span className="line-clamp-2 text-[12.5px] font-bold leading-tight">{c.name}</span>
                {c.is_investment && <SavingsBadge className="!absolute right-2 top-2" />}
              </button>
            ))}
            {g.add && (
              <button
                onClick={() => setEditing("new")}
                className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed border-line text-dim transition hover:border-[var(--accent)] hover:text-ink"
              >
                <Plus size={22} />
                <span className="text-[12.5px] font-bold">New</span>
              </button>
            )}
          </div>
        </section>
      ))}

      {editing && <CategorySheet category={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

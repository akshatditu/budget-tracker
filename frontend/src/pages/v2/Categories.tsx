import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useV2Categories, useV2Year } from "../../api/hooks";
import { useApp } from "../../lib/AppContext";
import { money, MONTH_NAMES } from "../../lib/format";
import type { BudgetCategory } from "../../types/api";
import CategorySheet from "../../components/v2/CategorySheet";
import CategoryTile from "../../components/v2/CategoryTile";
import SavingsBadge from "../../components/v2/SavingsBadge";

export default function Categories() {
  const { data: categories } = useV2Categories();
  const { year, month } = useApp();
  const { data: yv } = useV2Year(year);
  // This month's numbers on each tile, from the same year figures Budget and Home use.
  const stats = new Map(yv?.categories.map((c) => [c.category_id, { spent: c.spent_by_month[month - 1], budget: c.budget_by_month[month - 1] }]));
  const [editing, setEditing] = useState<BudgetCategory | "new" | null>(null);

  return (
    <div className="space-y-4">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">Categories</h1>
        <p className="text-sm text-muted">What you budget for, with {MONTH_NAMES[month - 1]} {year} on each. Add them to the annual budget or to any month.</p>
      </div>

      {(() => {
        const others = categories?.find((c) => c.name.toLowerCase() === "others");
        const inOthers = others ? yv?.categories.find((c) => c.category_id === others.id)?.spent ?? 0 : 0;
        const spentAll = yv?.totals.spent ?? 0;
        if (!others || inOthers < 1) return null;
        return (
          <Link to="/dashboard/sort-others" className="flex items-center gap-3 rounded-[var(--radius)] border border-line bg-surface px-4 py-3 hover:border-[var(--accent)]">
            <Sparkles size={18} className="shrink-0 text-[var(--accent2)]" />
            <span className="flex-1 text-[13.5px] text-dim">
              <strong className="num text-ink">{money(inOthers)}</strong> of {year}'s spending
              {spentAll > 0 && <> ({Math.round((inOthers / spentAll) * 100)}%)</>} is in Others. Sort it with suggestions from your notes.
            </span>
            <span className="text-[13px] font-bold text-[var(--accent2)]">Sort Others</span>
          </Link>
        );
      })()}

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
                {(() => {
                  const st = stats.get(c.id);
                  if (!st || (!st.spent && !st.budget)) return <span className="text-[11.5px] font-medium text-faint">Nothing in {MONTH_NAMES[month - 1].slice(0, 3)}</span>;
                  const over = st.budget > 0 && st.spent > st.budget && !c.is_investment;
                  return (
                    <span className={`text-[11.5px] font-semibold tabular-nums ${over ? "text-neg" : "text-dim"}`}>
                      {money(st.spent)}{st.budget > 0 ? ` of ${money(st.budget)}` : c.is_investment ? " saved" : " unplanned"}
                    </span>
                  );
                })()}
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

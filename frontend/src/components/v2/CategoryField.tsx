import { ChevronDown } from "lucide-react";
import type { BudgetCategory } from "../../types/api";
import CategoryTile from "./CategoryTile";

/** Compact "Category · Change" row used in entry and recurring sheets; opens the picker. */
export default function CategoryField({ category, onClick }: { category: BudgetCategory; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-[var(--radiusSm)] border border-line px-3 py-2.5 text-left transition hover:border-[var(--accent)]"
      style={{ background: "var(--bg)" }}
    >
      <CategoryTile icon={category.icon} color={category.color} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-wide text-faint">Category</span>
        <span className="block truncate text-[14px] font-bold">{category.name}</span>
      </span>
      <span className="text-[12px] font-bold text-[var(--accent2)]">Change</span>
      <ChevronDown size={16} className="text-dim" />
    </button>
  );
}

import type { BudgetCategory } from "../../types/api";
import { Sheet } from "../ui";
import CategoryTile from "./CategoryTile";

/** Pick one category from a list (used to add a row to a month). */
export default function CategoryPicker({ categories, onPick, onClose }: {
  categories: BudgetCategory[];
  onPick: (c: BudgetCategory) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open onClose={onClose} title="Add a category">
      {categories.length === 0 ? (
        <p className="py-6 text-center text-[13px] font-medium text-dim">Every category is already in this month.</p>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => onPick(c)}
              className="flex flex-col items-center gap-1.5 rounded-[var(--radiusSm)] border border-line px-1.5 py-3 text-center hover:border-[var(--accent)]"
            >
              <CategoryTile icon={c.icon} color={c.color} size={38} />
              <span className="line-clamp-2 text-[12px] font-bold leading-tight">{c.name}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

import type { BudgetCategory } from "../../types/api";
import { Sheet } from "../ui";
import CategoryTile from "./CategoryTile";

/** Pick one category from a list (adding a row to a month, or choosing where spending goes). */
export default function CategoryPicker({ categories, onPick, onClose, title = "Add a category", selectedId }: {
  categories: BudgetCategory[];
  onPick: (c: BudgetCategory) => void;
  onClose: () => void;
  title?: string;
  selectedId?: number | null;
}) {
  return (
    <Sheet open onClose={onClose} title={title}>
      {categories.length === 0 ? (
        <p className="py-6 text-center text-[13px] font-medium text-dim">Every category is already in this month.</p>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => onPick(c)}
              className="flex flex-col items-center gap-1.5 rounded-[var(--radiusSm)] border border-line px-1.5 py-3 text-center hover:border-[var(--accent)]"
              style={c.id === selectedId ? { borderColor: "var(--accent)", background: "var(--accentSoft)" } : undefined}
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

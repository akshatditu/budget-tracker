import type { ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { money } from "../../lib/format";
import type { BudgetCategory } from "../../types/api";
import CategoryTile from "./CategoryTile";
import SavingsBadge from "./SavingsBadge";

/** A category's budget as a card: name, amount and an edit button, then a line with
 *  what's spent and left. `left` defaults to amount − spent; `note` adds a third line.
 *  Tapping anywhere on the card edits it; `onRemove` adds a delete button. */
export default function BudgetCard({ category, amount, spent, left, leftLabel = "left", note, onEdit, onRemove }: {
  category: BudgetCategory;
  amount: number;
  spent: number;
  left?: number;
  leftLabel?: string;
  note?: ReactNode;
  onEdit: () => void;
  onRemove?: () => void;
}) {
  const remaining = left ?? amount - spent;
  const saving = category.is_investment;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onEdit())}
      className="flex h-full cursor-pointer w-full flex-col justify-start rounded-[var(--radiusSm)] border border-line bg-surface px-3.5 py-3 text-left transition hover:border-[var(--accent)]"
    >
      <div className="flex w-full items-center gap-3">
        <CategoryTile icon={category.icon} color={category.color} size={38} />
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <p className="min-w-0 truncate text-[14px] font-bold">{category.name}</p>
          {category.is_investment && <SavingsBadge />}
        </div>
        <span className="num shrink-0 text-[16px] font-extrabold">{money(amount)}</span>
        <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface2 text-dim">
          <Pencil size={13} />
        </span>
        {onRemove && (
          <button
            aria-label={`Remove ${category.name}`}
            title="Remove"
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface2 text-dim transition hover:text-neg"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
      <p className="mt-2 text-[12px] font-medium text-dim">
        <span className={spent > amount && left === undefined && !saving ? "font-bold text-neg" : ""}>{money(spent)} {saving ? "saved" : "spent"}</span>
        {" · "}
        {/* Saving more than planned is good news: say "ahead", never red "over". */}
        <span className={remaining < 0 ? (saving ? "font-bold text-[var(--accent2)]" : "font-bold text-neg") : ""}>
          {remaining < 0
            ? `${money(-remaining)} ${saving ? "ahead of plan" : "over"}`
            : `${money(remaining)} ${saving && leftLabel === "left" ? "to go" : leftLabel}`}
        </span>
      </p>
      {note && <p className="mt-0.5 truncate text-[11.5px] font-semibold text-faint">{note}</p>}
    </div>
  );
}

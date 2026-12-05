import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { money } from "../../lib/format";
import type { BudgetCategory, V2MonthRow } from "../../types/api";
import CategoryTile from "./CategoryTile";

const roundUp = (n: number, step: number) => Math.ceil(n / step) * step;

/** One category's amount for a month: input + slider. Yearly categories cap the slider at
 *  what's left of the annual amount and show the pool after this amount. `onCommit` fires
 *  when the user lets go of the slider or leaves the input. */
export default function AmountRow({ category, row, amount, onChange, onCommit, onRemove }: {
  category: BudgetCategory;
  row: V2MonthRow | undefined;
  amount: number;
  onChange: (amount: number) => void;
  onCommit?: (amount: number) => void;
  onRemove?: () => void;
}) {
  const spent = row?.spent ?? 0;
  const capped = row?.slider_max != null;
  // Uncapped (Monthly) sliders get a stable range from the starting amount.
  const [freeMax, setFreeMax] = useState(() => roundUp(Math.max(amount * 2, 10000), 1000));
  const max = capped ? Math.max(row!.slider_max!, amount) : Math.max(freeMax, amount);
  const step = max > 50000 ? 500 : 100;
  const left = capped ? row!.slider_max! - Math.max(amount, spent) : null;

  const [text, setText] = useState(String(amount));
  useEffect(() => setText(String(amount)), [amount]);
  const commitText = () => {
    const n = Math.max(0, Math.round(Number(text) || 0));
    if (n > freeMax * 0.8) setFreeMax(roundUp(n * 2, 1000)); // keep a typed amount mid-slider
    onChange(n);
    onCommit?.(n);
  };

  return (
    <div className="rounded-[var(--radiusSm)] border border-line bg-surface px-3.5 py-3">
      <div className="flex items-center gap-3">
        <CategoryTile icon={category.icon} color={category.color} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-bold">{category.name}</p>
          <p className="text-[11.5px] font-medium text-dim">
            {spent > 0 && <span className={spent > amount ? "font-bold text-neg" : ""}>{money(spent)} spent · </span>}
            {category.mode === "yearly"
              ? row?.annual == null
                ? "Yearly · no annual amount set"
                : left == null
                  ? `${money(row.pool)} left of ${money(row.annual)}`
                  : <span className={left < 0 ? "font-bold text-neg" : ""}>{left < 0 ? `${money(-left)} over the year` : `${money(left)} left of ${money(row.annual)}`}</span>
              : category.is_investment ? "Savings" : "Monthly"}
          </p>
          {!!row?.recurring && (
            <p className={`truncate text-[11px] font-semibold ${amount < row.recurring ? "text-warn" : "text-faint"}`}>
              Includes {row.recurring_names.join(", ")} ({money(row.recurring)})
            </p>
          )}
        </div>
        <div className="flex items-center rounded-[var(--radiusXs)] border border-line px-2" style={{ background: "var(--bg)" }}>
          <span className="text-[13px] font-bold text-faint">₹</span>
          <input
            inputMode="numeric"
            aria-label={`${category.name} amount`}
            className="num w-[84px] bg-transparent py-1.5 pl-1 text-right text-[15px] font-extrabold outline-none"
            value={text}
            onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={commitText}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
        </div>
        {onRemove && (
          <button aria-label={`Remove ${category.name}`} onClick={onRemove} className="grid h-7 w-7 place-items-center rounded-full text-faint hover:bg-surface2 hover:text-ink">
            <X size={15} />
          </button>
        )}
      </div>
      <input
        type="range"
        aria-label={`${category.name} slider`}
        className="mt-2.5 w-full accent-[var(--accent)]"
        min={0}
        max={max}
        step={step}
        value={amount}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
      />
    </div>
  );
}

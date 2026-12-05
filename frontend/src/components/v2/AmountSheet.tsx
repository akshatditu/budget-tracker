import { useState, type ReactNode } from "react";
import { money } from "../../lib/format";
import type { BudgetCategory } from "../../types/api";
import { Button, Sheet } from "../ui";
import CategoryTile from "./CategoryTile";

const roundUp = (n: number, step: number) => Math.ceil(n / step) * step;

/** Edit one category's amount: a bottom drawer on mobile, a modal on desktop.
 *  `cap` (what's left of the annual amount) limits the slider; `slider={false}` shows
 *  only the input. */
export default function AmountSheet({ category, title, initial, cap, slider = true, hint, onSave, onRemove, onClose }: {
  category: BudgetCategory;
  title: string;
  initial: number;
  cap?: number | null;
  slider?: boolean;
  hint?: (amount: number) => ReactNode;
  onSave: (amount: number) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(initial);
  const [text, setText] = useState(String(initial));
  const [freeMax] = useState(() => roundUp(Math.max(initial * 2, 10000), 1000));
  const max = cap != null ? Math.max(cap, amount) : Math.max(freeMax, amount);
  const step = max > 50000 ? 500 : 100;
  const set = (n: number) => { setAmount(n); setText(String(n)); };
  const save = () => { onSave(amount); onClose(); };

  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="mt-3 flex items-center gap-3">
        <CategoryTile icon={category.icon} color={category.color} size={44} />
        <p className="min-w-0 flex-1 truncate text-[15px] font-bold">{category.name}</p>
      </div>
      <div className="mt-4 flex items-center rounded-[var(--radiusSm)] border border-line px-3" style={{ background: "var(--bg)" }}>
        <span className="text-[18px] font-bold text-faint">₹</span>
        <input
          autoFocus
          inputMode="numeric"
          aria-label={`${category.name} amount`}
          className="num w-full bg-transparent py-3 pl-2 text-[22px] font-extrabold outline-none"
          value={text}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d]/g, "");
            setText(t);
            setAmount(Number(t) || 0);
          }}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
      </div>
      {slider && (
        <input
          type="range"
          aria-label={`${category.name} slider`}
          className="mt-4 w-full accent-[var(--accent)]"
          min={0}
          max={max}
          step={step}
          value={amount}
          onChange={(e) => set(Number(e.target.value))}
        />
      )}
      {(hint || cap != null) && (
        <p className="mt-2 text-[12.5px] font-medium text-dim">
          {hint ? hint(amount) : `Up to ${money(cap)} keeps you within the annual amount.`}
        </p>
      )}
      <div className="mt-5 flex items-center gap-2">
        {onRemove && (
          <Button variant="danger" onClick={() => { onRemove(); onClose(); }}>Remove</Button>
        )}
        <Button className="ml-auto" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={save}>Save</Button>
      </div>
    </Sheet>
  );
}

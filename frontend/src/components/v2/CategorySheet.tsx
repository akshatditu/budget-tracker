import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { useV2CategoryMutations } from "../../api/hooks";
import { errorDetail } from "../../lib/api";
import { COLORS } from "../../lib/v2/colors";
import { ICON_GROUPS } from "../../lib/v2/icons";
import type { BudgetCategory, CategoryMode } from "../../types/api";
import { Button, Input, Sheet } from "../ui";
import CategoryTile from "./CategoryTile";
import Toggle from "./Toggle";

const MODE_HINT: Record<CategoryMode, string> = {
  monthly: "Set an amount each month, like rent or groceries.",
  yearly: "Set one amount for the year and slide out a part of it each month, like fuel or travel.",
};

/** Create or edit a category: name, Monthly/Yearly, one icon, one colour, investment flag. */
export default function CategorySheet({ category, onClose }: { category: BudgetCategory | null; onClose: () => void }) {
  const { create, update, remove } = useV2CategoryMutations();
  const [name, setName] = useState(category?.name ?? "");
  const [mode, setMode] = useState<CategoryMode>(category?.mode ?? "monthly");
  const [icon, setIcon] = useState(category?.icon ?? "tag");
  const [color, setColor] = useState(category?.color ?? "teal");
  const [investment, setInvestment] = useState(category?.is_investment ?? false);
  // Open the picker on the group holding the current icon.
  const [group, setGroup] = useState(() => Math.max(0, ICON_GROUPS.findIndex((g) => g.icons.some(([k]) => k === icon))));
  const [query, setQuery] = useState("");

  const icons = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ICON_GROUPS[group].icons;
    return ICON_GROUPS.flatMap((g) => g.icons.filter(([key]) => key.includes(q) || g.label.toLowerCase().includes(q)));
  }, [group, query]);

  const busy = create.isPending || update.isPending || remove.isPending;
  const error = create.error || update.error || remove.error;
  const save = () => {
    const body = { name: name.trim(), icon, color, mode, is_investment: investment };
    if (category) update.mutate({ id: category.id, ...body }, { onSuccess: onClose });
    else create.mutate(body, { onSuccess: onClose });
  };

  const seg = (value: CategoryMode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(value)}
      className="flex-1 rounded-[var(--radiusXs)] py-2 text-[13px] font-bold transition"
      style={mode === value ? { background: "var(--surface)", color: "var(--ink)", boxShadow: "0 1px 3px rgba(0,0,0,.12)" } : { color: "var(--dim)" }}
    >
      {label}
    </button>
  );

  return (
    <Sheet open onClose={onClose} title={category ? "Edit category" : "New category"}>
      <div className="mt-3 flex items-center gap-3">
        <CategoryTile icon={icon} color={color} size={52} />
        <Input autoFocus={!category} placeholder="Category name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="mt-4">
        <div className="flex rounded-[var(--radiusSm)] bg-surface2 p-1">
          {seg("monthly", "Monthly")}
          {seg("yearly", "Yearly")}
        </div>
        <p className="mt-1.5 text-[12px] font-medium text-dim">{MODE_HINT[mode]}</p>
      </div>

      <p className="mb-2 mt-5 text-[12px] font-extrabold uppercase tracking-wide text-faint">Colour</p>
      <div className="grid grid-cols-6 gap-2.5">
        {COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-label={c.label}
            onClick={() => setColor(c.key)}
            className="grid aspect-square place-items-center rounded-full text-white"
            style={{ background: c.hex, outline: color === c.key ? `2px solid ${c.hex}` : "none", outlineOffset: 2 }}
          >
            {color === c.key && <Check size={16} strokeWidth={3} />}
          </button>
        ))}
      </div>

      <p className="mb-2 mt-5 text-[12px] font-extrabold uppercase tracking-wide text-faint">Icon</p>
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <Input placeholder="Search icons" value={query} onChange={(e) => setQuery(e.target.value)} className="!py-2 pl-9 text-sm" />
      </div>
      {!query && (
        <div className="scwrap -mx-5 mt-2.5 flex gap-1.5 overflow-x-auto px-5 pb-1">
          {ICON_GROUPS.map((g, i) => (
            <button
              key={g.label}
              type="button"
              onClick={() => setGroup(i)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold ${i === group ? "pill-accent" : "pill-muted"}`}
            >
              {g.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2.5 grid grid-cols-6 gap-2">
        {icons.map(([key, Icon]) => (
          <button
            key={key}
            type="button"
            aria-label={key}
            onClick={() => setIcon(key)}
            className="grid aspect-square place-items-center rounded-[var(--radiusXs)] border transition"
            style={icon === key ? { borderColor: "var(--accent)", background: "var(--accentSoft)", color: "var(--accent2)" } : { borderColor: "var(--border)", color: "var(--dim)" }}
          >
            <Icon size={20} />
          </button>
        ))}
        {icons.length === 0 && <p className="col-span-6 py-3 text-center text-[12.5px] font-medium text-dim">No icons match.</p>}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 rounded-[var(--radiusSm)] border border-line px-3.5 py-3">
        <div>
          <p className="text-[13.5px] font-bold">Savings / investment</p>
          <p className="text-[12px] font-medium text-dim">Counted as money kept, not money spent.</p>
        </div>
        <Toggle on={investment} onChange={() => setInvestment((v) => !v)} label="Savings or investment" />
      </div>

      {error && <p className="mt-3 text-[12.5px] font-semibold text-neg">{errorDetail(error)}</p>}
      <div className="mt-5 flex items-center gap-2">
        {category && (
          <Button variant="danger" disabled={busy} onClick={() => remove.mutate(category.id, { onSuccess: onClose })}>
            Remove
          </Button>
        )}
        <Button className="ml-auto" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !name.trim()} onClick={save}>{category ? "Save" : "Add category"}</Button>
      </div>
    </Sheet>
  );
}

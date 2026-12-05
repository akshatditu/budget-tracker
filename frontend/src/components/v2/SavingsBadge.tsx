import { TrendingUp } from "lucide-react";

/** Small green icon marking a savings/investment category, with a hover tooltip. */
export default function SavingsBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`group relative inline-flex shrink-0 ${className}`} aria-label="Savings category">
      <span className="grid h-6 w-6 place-items-center rounded-full pill-pos"><TrendingUp size={13} strokeWidth={2.5} /></span>
      <span role="tooltip" className="pointer-events-none absolute right-0 top-7 z-10 hidden whitespace-nowrap rounded-[var(--radiusXs)] px-2 py-1 text-[11px] font-semibold shadow-[var(--shadow)] group-hover:block"
        style={{ background: "var(--text)", color: "var(--surface)" }}>
        Savings category: counted as money kept, not spent
      </span>
    </span>
  );
}

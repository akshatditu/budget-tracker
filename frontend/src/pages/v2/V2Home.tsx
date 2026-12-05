import { Sparkles } from "lucide-react";
import { useApp } from "../../lib/AppContext";
import { EmptyState } from "../../components/ui";

/** Placeholder for a v2 year until its screens (Categories, Budget, logging) land. */
export default function V2Home() {
  const { year, setYear } = useApp();
  return (
    <EmptyState
      icon={Sparkles}
      title={`${year} runs on the new budget`}
      hint="Categories, month budgets and logging for the new version are on their way. Older years keep working as before."
      action={
        <button className="text-sm font-bold text-accent2 underline" onClick={() => setYear(year - 1)}>
          Go to {year - 1}
        </button>
      }
    />
  );
}

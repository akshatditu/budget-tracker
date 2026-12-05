import { useYears } from "../../api/hooks";
import { useApp } from "../AppContext";

/** True when the selected year runs on v2 (flat categories). */
export function useIsV2(): boolean {
  const { year } = useApp();
  const { data: years } = useYears();
  return years?.find((y) => y.year === year)?.version === 2;
}

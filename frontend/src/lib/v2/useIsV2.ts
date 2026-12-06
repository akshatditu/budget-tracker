import { useYears } from "../../api/hooks";
import { useApp } from "../AppContext";

/** True when the selected year runs on v2 (flat categories). A year with a classic and a
 * v2 copy shows the one the user picked, else its live copy. */
export function useIsV2(): boolean {
  const { year, versionPick } = useApp();
  const { data: years = [] } = useYears();
  const copies = years.filter((y) => y.year === year);
  const version = copies.length > 1 ? versionPick[year] ?? copies.find((y) => y.live)?.version : copies[0]?.version;
  return version === 2;
}

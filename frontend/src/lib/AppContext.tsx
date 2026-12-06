import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

interface AppContextValue {
  year: number;
  setYear: Dispatch<SetStateAction<number>>;
  month: number;
  setMonth: Dispatch<SetStateAction<number>>;
  /** Which copy (1 = classic, 2 = new) the user is viewing, for years that have both. */
  versionPick: Record<number, 1 | 2>;
  pickVersion: (year: number, version: 1 | 2) => void;
}

const AppContext = createContext<AppContextValue | null>(null);
const now = new Date();

export function AppProvider({ children }: { children: ReactNode }) {
  const [year, setYear] = useState<number>(() => Number(localStorage.getItem("bt.year")) || now.getFullYear());
  const [month, setMonth] = useState<number>(() => Number(localStorage.getItem("bt.month")) || now.getMonth() + 1);

  useEffect(() => localStorage.setItem("bt.year", String(year)), [year]);
  const [versionPick, setVersionPick] = useState<Record<number, 1 | 2>>(
    () => JSON.parse(localStorage.getItem("bt.yearVersion") ?? "{}"),
  );

  useEffect(() => localStorage.setItem("bt.month", String(month)), [month]);
  useEffect(() => localStorage.setItem("bt.yearVersion", JSON.stringify(versionPick)), [versionPick]);

  const value = useMemo<AppContextValue>(
    () => ({
      year, setYear, month, setMonth, versionPick,
      pickVersion: (y, v) => setVersionPick((p) => ({ ...p, [y]: v })),
    }),
    [year, month, versionPick],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
};

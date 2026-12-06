import { useEffect, useMemo, useState } from "react";
import { useCategories, useCreateYear, useSubcategories, useYears } from "../api/hooks";
import { errorDetail } from "../lib/api";
import { sectionColor } from "../lib/format";
import { V2_FIRST_YEAR } from "../types/api";
import { Button, Field, Modal, Select } from "./ui";

/** Create a budget year: carry over picked sections/items from an existing year (with their
 *  budgets), or start fresh with nothing. Either way, the new year's sections never show up
 *  in other years. The API only allows "start fresh" for years that haven't started yet. */
export default function NewYearDialog(props: { year: number; onClose: () => void; onCreated: (year: number) => void }) {
  return props.year >= V2_FIRST_YEAR ? <NewV2YearDialog {...props} /> : <NewV1YearDialog {...props} />;
}

/** A v2 year (2027+) starts fresh on the new budget: nothing is carried over from older years. */
function NewV2YearDialog({ year, onClose, onCreated }: { year: number; onClose: () => void; onCreated: (year: number) => void }) {
  const createYear = useCreateYear();
  return (
    <Modal open onClose={onClose} title={`Create ${year} budget`}>
      <p className="text-[13.5px] font-medium text-dim">
        {year} uses the new budget: simple categories with monthly or yearly amounts. It starts fresh, and
        older years stay exactly as they are.
      </p>
      {createYear.error && <p className="mt-3 text-[12.5px] font-semibold text-neg">{errorDetail(createYear.error)}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button disabled={createYear.isPending} onClick={() => createYear.mutate({ year }, { onSuccess: () => onCreated(year) })}>
          {createYear.isPending ? "Creating…" : `Create ${year}`}
        </Button>
      </div>
    </Modal>
  );
}

function NewV1YearDialog({ year, onClose, onCreated }: {
  year: number; onClose: () => void; onCreated: (year: number) => void;
}) {
  // Only classic copies can be carried into a classic year.
  const { data: allYears = [] } = useYears();
  const years = allYears.filter((y) => y.version === 1);
  const createYear = useCreateYear();
  const canStartFresh = year > new Date().getFullYear();

  // Default source: the closest earlier year, else the latest one.
  const defaultSource = (years.find((y) => y.year < year) ?? years[0])?.year;
  const [source, setSource] = useState<number | undefined>(defaultSource);
  const [mode, setMode] = useState<"carry" | "fresh">("carry");
  useEffect(() => { if (source === undefined) setSource(defaultSource); }, [source, defaultSource]);

  const { data: categories = [] } = useCategories(source);
  const { data: subsData } = useSubcategories(false, source);
  const subs = useMemo(() => subsData ?? [], [subsData]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  // Everything starts ticked whenever the source year's items load.
  useEffect(() => setPicked(new Set(subs.map((s) => s.id))), [subs]);

  const sections = useMemo(
    () => categories.map((c) => ({ ...c, items: subs.filter((s) => s.category_id === c.id) })),
    [categories, subs]
  );
  const toggle = (ids: number[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const carry = mode === "carry" && source !== undefined;
  const create = () =>
    createYear.mutate(
      carry ? { year, copy_structure_from: source, subcategory_ids: [...picked] } : { year },
      { onSuccess: () => onCreated(year) }
    );

  const radio = (value: "carry" | "fresh", label: string, hint: string, disabled = false) => (
    <label className={`flex cursor-pointer gap-2.5 rounded-[var(--radiusSm)] border px-3 py-2.5 ${mode === value ? "border-[var(--accent)] bg-accentsoft" : "border-line"} ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <input type="radio" className="mt-1" checked={mode === value} disabled={disabled} onChange={() => setMode(value)} />
      <span>
        <span className="block text-[13.5px] font-bold">{label}</span>
        <span className="block text-[12px] font-medium text-dim">{hint}</span>
      </span>
    </label>
  );

  return (
    <Modal open onClose={onClose} title={`Create ${year} budget`}>
      <div className="space-y-2.5">
        {radio("carry", "Carry over sections", "Pick what to bring across. Picked items keep their budget amounts.", years.length === 0)}
        {radio("fresh", "Start fresh", canStartFresh ? "Nothing is carried over. Add your own sections." : `${year} has already started, so it has to be carried over from another year.`, !canStartFresh)}
      </div>

      {carry && (
        <div className="mt-4">
          <Field label="Carry over from">
            <Select value={source} onChange={(e) => setSource(Number(e.target.value))}>
              {years.map((y) => <option key={y.id} value={y.year}>{y.year}</option>)}
            </Select>
          </Field>
          <div className="mt-3 max-h-72 space-y-3 overflow-y-auto pr-1">
            {sections.map((c) => {
              const ids = c.items.map((s) => s.id);
              const all = ids.length > 0 && ids.every((id) => picked.has(id));
              return (
                <div key={c.id}>
                  <label className="flex items-center gap-2 text-[13.5px] font-extrabold">
                    <input type="checkbox" checked={all} disabled={ids.length === 0} onChange={() => toggle(ids, !all)} />
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: sectionColor(c.name) }} />
                    {c.name}
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 pl-6">
                    {c.items.map((s) => (
                      <label key={s.id} className="flex items-center gap-2 truncate text-[12.5px] font-medium text-dim">
                        <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle([s.id], !picked.has(s.id))} />
                        <span className="truncate">{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[12px] font-medium text-dim">{picked.size} of {subs.length} items selected</p>
        </div>
      )}

      {createYear.error && <p className="mt-3 text-[12.5px] font-semibold text-neg">{errorDetail(createYear.error)}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button disabled={createYear.isPending || (mode === "carry" && !carry)} onClick={create}>
          {createYear.isPending ? "Creating…" : `Create ${year}`}
        </Button>
      </div>
    </Modal>
  );
}

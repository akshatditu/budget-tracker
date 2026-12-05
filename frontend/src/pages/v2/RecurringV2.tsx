import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Repeat, Wallet } from "lucide-react";
import { useV2Categories, useV2Recurring, useV2RecurringMutations } from "../../api/hooks";
import { errorDetail } from "../../lib/api";
import { money } from "../../lib/format";
import { FREQUENCIES, freq } from "../../lib/recurring";
import type { Frequency, RecurringKind, V2Recurring } from "../../types/api";
import { Button, DateField, EmptyState, Input, Select, Sheet } from "../../components/ui";
import CategoryField from "../../components/v2/CategoryField";
import CategoryPicker from "../../components/v2/CategoryPicker";
import CategoryTile from "../../components/v2/CategoryTile";
import Toggle from "../../components/v2/Toggle";

const today = () => new Date().toISOString().slice(0, 10);
const fmt = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function RecurringSheet({ item, onClose }: { item: V2Recurring | null; onClose: () => void }) {
  const { data: categories = [] } = useV2Categories();
  const { create, update, remove } = useV2RecurringMutations();
  const [kind, setKind] = useState<RecurringKind>(item?.kind ?? "expense");
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [picked, setPicked] = useState<number | null>(item?.category_id ?? null);
  const [picking, setPicking] = useState(false);
  // Payments default to "Others" (else the first category) until one is picked, like Add spending.
  const fallback = categories.find((c) => c.name.toLowerCase() === "others") ?? categories[0];
  const categoryId = picked ?? fallback?.id ?? null;
  const category = categories.find((c) => c.id === categoryId);
  const [frequency, setFrequency] = useState<Frequency>(item?.frequency ?? "monthly");
  const [start, setStart] = useState(item?.start_date ?? today());
  const busy = create.isPending || update.isPending || remove.isPending;
  const error = create.error || update.error || remove.error;
  const ready = name.trim() && Number(amount) > 0 && (kind === "income" || categoryId);

  const save = () => {
    if (item) update.mutate({ id: item.id, name: name.trim(), amount: Number(amount), category_id: kind === "income" ? null : categoryId }, { onSuccess: onClose });
    else create.mutate({ kind, name: name.trim(), amount: Number(amount), category_id: kind === "income" ? null : categoryId, frequency, start_date: start }, { onSuccess: onClose });
  };
  const seg = (value: RecurringKind, label: string) => (
    <button type="button" disabled={!!item} onClick={() => setKind(value)} className="flex-1 rounded-[var(--radiusXs)] py-2 text-[13px] font-bold"
      style={kind === value ? { background: "var(--surface)", color: "var(--ink)", boxShadow: "0 1px 3px rgba(0,0,0,.12)" } : { color: "var(--dim)" }}>
      {label}
    </button>
  );

  return (
    <Sheet open onClose={onClose} title={item ? "Edit recurring" : "New recurring"}>
      <div className="mt-3 flex rounded-[var(--radiusSm)] bg-surface2 p-1">{seg("expense", "Payment")}{seg("income", "Income")}</div>
      <div className="mt-2 flex items-baseline justify-center gap-1 py-2">
        <span className="text-[26px] font-extrabold text-faint">₹</span>
        <input
          autoFocus={!item}
          inputMode="decimal"
          aria-label="Amount"
          placeholder="0"
          className="num w-[60%] bg-transparent text-center text-[40px] font-extrabold outline-none"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
        />
      </div>
      <Input placeholder={kind === "income" ? "Name, e.g. Salary" : "Name, e.g. Netflix"} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      {kind === "expense" && (
        <div className="mt-3">
          {category ? <CategoryField category={category} onClick={() => setPicking(true)} /> : (
            <p className="py-3 text-center text-[12.5px] font-medium text-dim">
              Add categories first in the <Link className="font-bold underline" to="/dashboard/categories" onClick={onClose}>Categories</Link> tab.
            </p>
          )}
        </div>
      )}
      {!item && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            {FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </Select>
          <DateField value={start} onChange={setStart} />
        </div>
      )}
      {error && <p className="mt-3 text-[12.5px] font-semibold text-neg">{errorDetail(error)}</p>}
      <div className="mt-5 flex items-center gap-2">
        {item && <Button variant="danger" disabled={busy} onClick={() => remove.mutate(item.id, { onSuccess: onClose })}>Delete</Button>}
        <Button className="flex-1 justify-center !py-3 text-[15px]" disabled={busy || !ready} onClick={save}>{item ? "Save" : "Add"}</Button>
      </div>
      {picking && (
        <CategoryPicker
          title="Pick a category"
          categories={categories}
          selectedId={categoryId}
          onPick={(c) => { setPicked(c.id); setPicking(false); }}
          onClose={() => setPicking(false)}
        />
      )}
    </Sheet>
  );
}

/** v2 Recurring: payments post into their category on the due date (counting against its
 *  budget); income posts to Income. Both pre-fill and feed the month automatically. */
export default function RecurringV2() {
  const { data: items = [] } = useV2Recurring();
  const { data: categories = [] } = useV2Categories(true);
  const { update } = useV2RecurringMutations();
  const [editing, setEditing] = useState<V2Recurring | "new" | null>(null);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const groups: [string, V2Recurring[]][] = [
    ["Payments", items.filter((i) => i.kind === "expense")],
    ["Income", items.filter((i) => i.kind === "income")],
  ];

  return (
    <div className="space-y-4 pb-6">
      <div className="hidden lg:block">
        <h1 className="text-[26px] font-extrabold tracking-tight">Recurring</h1>
        <p className="text-sm text-muted">Posted automatically on the due date.</p>
      </div>
      {items.length === 0 && <EmptyState icon={Repeat} title="Nothing recurring yet" hint="Add rent, subscriptions, SIPs or your salary." />}
      {groups.map(([label, list]) => list.length > 0 && (
        <div key={label}>
          <p className="mb-1.5 px-1 text-[12px] font-extrabold uppercase tracking-wide text-faint">{label}</p>
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radiusSm)] border border-line bg-surface">
            {list.map((r) => {
              const c = r.category_id ? byId.get(r.category_id) : undefined;
              return (
                <div key={r.id} className="flex items-center gap-3 px-3.5 py-3">
                  <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setEditing(r)}>
                    {c ? <CategoryTile icon={c.icon} color={c.color} size={36} /> : (
                      <span className="grid h-9 w-9 place-items-center rounded-[30%]" style={{ background: "var(--accentSoft)", color: "var(--accent2)" }}><Wallet size={18} /></span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-bold">{r.name}</p>
                      <p className="truncate text-[12px] font-medium text-dim">
                        {money(r.amount)} · {freq(r.frequency).label.toLowerCase()}{r.active ? ` · next ${fmt(r.next_due_date)}` : " · paused"}
                        {c ? ` · ${c.name}` : ""}
                      </p>
                    </div>
                  </button>
                  <Toggle on={r.active} onChange={() => update.mutate({ id: r.id, active: !r.active })} label={`${r.name} active`} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <Button variant="outline" className="w-full justify-center" onClick={() => setEditing("new")}><Plus size={15} /> Add recurring</Button>
      {editing && <RecurringSheet item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

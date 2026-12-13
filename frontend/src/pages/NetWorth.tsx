import { useState } from "react";
import { Clock, Plus } from "lucide-react";
import { useApp } from "../lib/AppContext";
import { useAssetHistory, useAssets, useAssetMutations, useDashboard } from "../api/hooks";
import RowMenu from "../components/RowMenu";
import { money, MONTH_SHORT } from "../lib/format";
import { ASSET_CATEGORIES, assetColor } from "../lib/assets";
import { Input, Select, Button } from "../components/ui";
import type { AssetHolding } from "../types/api";

const card = "rounded-[var(--radius)] border border-line bg-surface p-5 shadow-[var(--shadow)]";

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTH_SHORT[m - 1]} ${y}`;
};

interface Draft {
  category: string;
  name: string;
  amount: string;
  owner: string;
}
const blank = (owner = ""): Draft => ({ category: "Stocks", name: "", amount: "", owner });

/** A holding not updated for this long gets flagged, so an old figure isn't read as current. */
const STALE_DAYS = 60;
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(`${iso}T00:00:00`).getTime()) / 86_400_000);
const NO_OWNER = "Not set";
const ownerOf = (a: AssetHolding) => a.owner?.trim() || NO_OWNER;

/** Shared add/edit editor — a compact inline panel with no date field (the date
 *  is stamped automatically server-side to the day of the edit). */
function Editor({
  draft,
  setDraft,
  onSave,
  onCancel,
  inBank,
  owners,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  inBank?: number;
  owners: string[];
}) {
  // Picking "Bank Balance" prefills the amount from the dashboard's In-bank figure.
  const pickCategory = (category: string) => {
    const prefill =
      category === "Bank Balance" && inBank != null && !draft.amount ? String(Math.round(inBank)) : draft.amount;
    setDraft({ ...draft, category, amount: prefill });
  };
  const label = "flex min-w-0 flex-col gap-1.5";
  const labelText = "text-[12px] font-semibold text-dim";
  return (
    <div className="my-2.5 flex flex-wrap items-end gap-2.5 rounded-[var(--radiusSm)] border border-line bg-surface2 p-3.5">
      <label className={`${label} flex-[1_1_9rem]`}>
        <span className={labelText}>Category</span>
        <Select value={draft.category} onChange={(e) => pickCategory(e.target.value)}>
          {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </label>
      <label className={`${label} flex-[1_1_10rem]`}>
        <span className={labelText}>Name <span className="font-medium text-faint">(optional)</span></span>
        <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="TCS / HDFC FD / …" />
      </label>
      <label className={`${label} flex-[1_1_8rem]`}>
        <span className={labelText}>Owner <span className="font-medium text-faint">(optional)</span></span>
        <Input list="nw-owners" value={draft.owner} maxLength={60} onChange={(e) => setDraft({ ...draft, owner: e.target.value })} placeholder="You / Anjali / Papa" />
        <datalist id="nw-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
      </label>
      <label className={`${label} flex-[1_1_8rem]`}>
        <span className={labelText}>Amount (₹)</span>
        <Input type="number" inputMode="numeric" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0" />
      </label>
      <div className="flex gap-2">
        <Button onClick={onSave}>Save</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export default function NetWorth() {
  const { year } = useApp();
  const { data: assets = [] } = useAssets();
  const { data: history = [] } = useAssetHistory();
  const { create, update, remove } = useAssetMutations();
  const { data: dash } = useDashboard(year);
  const inBank = dash?.kpis.remaining_in_bank;

  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(blank());
  const [owner, setOwner] = useState<string | null>(null); // null = everyone

  const owners = [...new Set(assets.map(ownerOf))].sort((a, b) => (a === NO_OWNER ? 1 : b === NO_OWNER ? -1 : a.localeCompare(b)));
  const named = owners.filter((o) => o !== NO_OWNER);
  const shown = owner ? assets.filter((a) => ownerOf(a) === owner) : assets;

  const startAdd = () => { setEditingId(null); setDraft(blank(owner && owner !== NO_OWNER ? owner : "")); setAdding(true); };
  const startEdit = (a: AssetHolding) => {
    setAdding(false);
    setDraft({ category: a.category, name: a.name || "", amount: String(a.amount), owner: a.owner || "" });
    setEditingId(a.id);
  };
  const cancel = () => { setAdding(false); setEditingId(null); setDraft(blank()); };
  const payload = () => ({ category: draft.category, name: draft.name.trim() || null, owner: draft.owner.trim() || null, amount: Number(draft.amount) });

  const saveAdd = () => {
    if (!(Number(draft.amount) > 0)) return;
    create.mutate(payload(), { onSuccess: cancel });
  };
  const saveEdit = (id: number) => {
    if (!(Number(draft.amount) > 0)) return;
    update.mutate({ id, ...payload() }, { onSuccess: cancel });
  };

  const total = shown.reduce((s, a) => s + a.amount, 0);
  const lastUpdated = shown.reduce<string | null>((max, a) => (max && max >= a.as_of_date ? max : a.as_of_date), null);
  const stale = shown.filter((a) => daysSince(a.as_of_date) > STALE_DAYS);
  const rows = [...shown].sort((a, b) => b.amount - a.amount);

  // Category totals, biggest first: a ranked list reads better than a 9-slice donut.
  const byCategory = ASSET_CATEGORIES.map((category) => ({
    category,
    amount: shown.filter((a) => a.category === category).reduce((s, a) => s + a.amount, 0),
  }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const top = byCategory[0]?.amount ?? 0;

  const pill = (value: string | null, text: string) => (
    <button key={text} onClick={() => setOwner(value)} aria-pressed={owner === value}
      className={`rounded-full px-3.5 py-1.5 text-[13px] font-bold transition ${owner === value ? "bg-ink text-surface" : "bg-surface2 text-ink hover:bg-[var(--border)]"}`}>
      {text}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="hidden lg:block">
          <div className="text-[12px] font-semibold uppercase tracking-[.12em] text-dim">Portfolio</div>
          <h1 className="text-[28px] font-extrabold tracking-tight">Net Worth</h1>
        </div>
        <div className="ml-auto text-right">
          <div className="num text-[34px] font-extrabold leading-none tracking-tight">{money(total)}</div>
          {lastUpdated && (
            <div className="mt-1.5 text-[13px] text-dim">
              Latest update {fmtDate(lastUpdated)}
              {stale.length > 0 && <span className="font-semibold text-warn"> · {stale.length} not updated in {STALE_DAYS}+ days</span>}
            </div>
          )}
        </div>
      </div>

      {named.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Owner">
          {pill(null, "Everyone")}
          {owners.map((o) => pill(o, o))}
        </div>
      )}

      <History points={history} everyone={owner != null} />

      <div className="flex flex-wrap items-start gap-4">
        {/* Holdings */}
        <div className={`${card} min-w-0`} style={{ flex: "2 1 400px" }}>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-extrabold tracking-tight">
              Holdings <span className="font-bold text-faint">({shown.length})</span>
            </h2>
            <Button onClick={startAdd}><Plus size={16} /> Add asset</Button>
          </div>

          {adding && <Editor draft={draft} setDraft={setDraft} onSave={saveAdd} onCancel={cancel} inBank={inBank} owners={named} />}

          {shown.length === 0 && !adding && (
            <div className="py-11 text-center">
              <div className="text-[15px] font-semibold text-dim">No assets yet</div>
              <div className="mt-1 text-[13px] text-faint">Add your first holding to start tracking.</div>
            </div>
          )}

          <div className="mt-2">
            {rows.map((a) => {
              if (editingId === a.id) {
                return <Editor key={a.id} draft={draft} setDraft={setDraft} onSave={() => saveEdit(a.id)} onCancel={cancel} inBank={inBank} owners={named} />;
              }
              const age = daysSince(a.as_of_date);
              const old = age > STALE_DAYS;
              return (
                <div key={a.id} className="flex items-center gap-3.5 border-b border-line py-3.5">
                  <span className="h-[11px] w-[11px] shrink-0 rounded-full" style={{ background: assetColor(a.category) }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-[15px] font-semibold">{a.name || a.category}</span>
                      {a.owner && !owner && <span className="rounded-full bg-surface2 px-2 py-0.5 text-[11.5px] font-bold text-dim">{a.owner}</span>}
                    </div>
                    <div className="truncate text-[13px] text-dim">{a.name ? a.category : "—"}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="num text-[16px] font-semibold">{money(a.amount)}</div>
                    <div className={`mt-0.5 flex items-center justify-end gap-1 text-[12px] ${old ? "font-semibold text-warn" : "text-faint"}`}>
                      {old && <Clock size={12} />}
                      {old ? `${Math.round(age / 30)} months old · ${fmtDate(a.as_of_date)}` : `Updated ${fmtDate(a.as_of_date)}`}
                    </div>
                  </div>
                  <RowMenu label={a.name || a.category} onEdit={() => startEdit(a)} onDelete={() => remove.mutate(a.id)} />
                </div>
              );
            })}
          </div>

          {shown.length > 0 && (
            <div className="flex items-center justify-between pt-4">
              <span className="text-[15px] font-bold">{owner ? `${owner}'s total` : "Total net worth"}</span>
              <span className="num text-[17px] font-bold">{money(total)}</span>
            </div>
          )}
        </div>

        {/* Breakdown: categories ranked, each with a bar against the biggest */}
        <div className={`${card} min-w-0`} style={{ flex: "1 1 280px" }}>
          <h2 className="mb-2 text-[17px] font-extrabold tracking-tight">Breakdown</h2>
          {byCategory.length === 0 ? (
            <div className="pb-2 text-[13px] text-faint">Nothing to break down yet.</div>
          ) : (
            <div className="flex flex-col">
              {byCategory.map((c) => (
                <div key={c.category} className="border-b border-line py-2.5 last:border-0">
                  <div className="flex items-baseline gap-2.5">
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{c.category}</span>
                    <span className="shrink-0 text-[12px] text-faint">{Math.round((c.amount / total) * 100)}%</span>
                    <span className="num min-w-[84px] shrink-0 text-right text-[14px] font-semibold">{money(c.amount)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2">
                    <div className="h-full rounded-full" style={{ width: `${(c.amount / top) * 100}%`, background: assetColor(c.category) }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A line of monthly totals. The axis spans the values' own range (labelled at both
 *  ends), so month-to-month changes are visible on a large total. */
function Line({ points, label }: { points: { month: string; amount: number }[]; label: (iso: string) => string }) {
  const W = 600, H = 120, P = 8;
  const vals = points.map((p) => p.amount);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i: number) => P + (i / (points.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.amount).toFixed(1)}`).join(" ");
  return (
    <div className="mt-3">
      <div className="flex gap-3">
        <div className="flex shrink-0 flex-col justify-between py-0.5 text-right text-[11px] font-semibold text-faint">
          <span className="num">{money(hi)}</span><span className="num">{money(lo)}</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-32 w-full" role="img"
          aria-label={points.map((p) => `${label(p.month)} ${money(p.amount)}`).join(", ")}>
          <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {points.map((p, i) => <circle key={p.month} cx={x(i)} cy={y(p.amount)} r="3.5" fill="var(--accent)" vectorEffect="non-scaling-stroke"><title>{`${label(p.month)}: ${money(p.amount)}`}</title></circle>)}
        </svg>
      </div>
      <div className="mt-1.5 flex justify-between pl-[88px] text-[11px] font-semibold text-dim">
        {points.map((p) => <span key={p.month}>{label(p.month)}</span>)}
      </div>
    </div>
  );
}

/** Net worth over time: one point per month it changed. History starts with the first
 *  change after it began being recorded, so early on there's only a point or two. */
function History({ points, everyone }: { points: { month: string; amount: number }[]; everyone: boolean }) {
  const label = (iso: string) => {
    const [y, m] = iso.split("-").map(Number);
    return `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`;
  };
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <section className={card} aria-label="Net worth over time">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-extrabold tracking-tight">Over time{everyone && <span className="text-[13px] font-semibold text-dim"> · everyone</span>}</h2>
        {points.length > 1 && (
          <span className="text-[13px] text-dim">
            {last.amount >= first.amount ? "Up" : "Down"} <strong className="num text-ink">{money(Math.abs(last.amount - first.amount))}</strong> since {label(first.month)}
          </span>
        )}
      </div>
      {points.length < 2 ? (
        <p className="mt-2 text-[13px] text-dim">
          Net worth is now recorded each month you update a holding. The chart fills in from {points[0] ? label(points[0].month) : "your next update"}.
        </p>
      ) : (
        <Line points={points} label={label} />
      )}
    </section>
  );
}

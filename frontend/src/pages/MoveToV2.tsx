import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, X } from "lucide-react";
import { useMigrateActions, useMigrateStatus, useMigrateVerify, useV2Categories } from "../api/hooks";
import { Button, Input, Select } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { errorDetail } from "../lib/api";
import { MONTH_SHORT, money } from "../lib/format";
import { V2_FIRST_YEAR, type MigrateResult, type MigrateRow } from "../types/api";

/** The classic year this page moves onto v2 (2026). */
const YEAR = V2_FIRST_YEAR - 1;
const card = "rounded-[var(--radius)] border border-line bg-surface p-[17px] shadow-[var(--shadow)]";
const cardTitle = "mb-1 text-[14px] font-extrabold tracking-tight";
const hint = "mb-3.5 text-[13px] text-dim";
const sheetKey = `bt.migrate.${YEAR}`;
const NEW = "new";

/** Move classic 2026 onto the new budget side by side: map items, dry run, copy, check,
 * switch, roll back. Old 2026 is never changed here. */
export default function MoveToV2() {
  const { data: status } = useMigrateStatus(YEAR);
  const { data: verified } = useMigrateVerify(YEAR, !!status?.has_new);
  const actions = useMigrateActions(YEAR);

  if (!status) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-3.5">
      <h1 className="text-[22px] font-extrabold tracking-tight lg:text-[26px]">Move {YEAR} to the new budget</h1>
      <p className="text-[13px] text-dim">
        This makes a second copy of {YEAR} in the new budget. Classic {YEAR} is only read, never changed, and stays
        until you delete it. Roll back removes the new copy and puts everything back as it is now.
      </p>
      {!status.has_classic ? (
        <div className={card}>You don't have a classic {YEAR} to move.</div>
      ) : status.has_new ? (
        <CopyPanel liveVersion={status.live_version} result={verified} actions={actions} />
      ) : (
        <MappingSheet actions={actions} />
      )}
    </div>
  );
}

function MappingSheet({ actions }: { actions: ReturnType<typeof useMigrateActions> }) {
  const { data: status } = useMigrateStatus(YEAR);
  const { data: categories = [] } = useV2Categories();
  const proposal = useMemo(() => status?.proposal ?? [], [status]);
  const [rows, setRows] = useState<Record<number, MigrateRow>>({});
  const [backedUp, setBackedUp] = useState(false);
  const [tested, setTested] = useState<string | null>(null); // the sheet the last passing dry run used

  // Start from the last sheet used (a re-sync), else the suggestions.
  useEffect(() => {
    const saved: Record<number, MigrateRow> = JSON.parse(localStorage.getItem(sheetKey) ?? "{}");
    const ids = new Set(categories.map((c) => c.id));
    setRows(Object.fromEntries(proposal.map((p) => {
      const s = saved[p.subcategory_id];
      const keep = s && (s.category_id === null || ids.has(s.category_id));
      return [p.subcategory_id, keep ? s : {
        subcategory_id: p.subcategory_id, category_id: p.category_id, new_name: p.new_name,
        is_investment: p.is_investment, archived: false,
      }];
    })));
  }, [proposal, categories]);

  const list = proposal.map((p) => rows[p.subcategory_id]).filter(Boolean);
  const key = JSON.stringify(list);
  useEffect(() => { if (list.length) localStorage.setItem(sheetKey, JSON.stringify(rows)); }, [rows, list.length]);
  const set = (id: number, patch: Partial<MigrateRow>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));

  const dry = actions.dryRun;
  const dryRun = () => dry.mutate(list, { onSuccess: (r) => setTested(r.verify.ok ? key : null) });
  const newCount = new Set(list.filter((r) => r.category_id === null).map((r) => r.new_name?.trim().toLowerCase())).size;
  const txns = proposal.reduce((a, p) => a + p.txns, 0);

  return (
    <>
      <div className={card}>
        <div className={cardTitle}>1. Where each {YEAR} item goes</div>
        <div className={hint}>
          {proposal.length} items, {txns} transactions, {newCount} new {newCount === 1 ? "category" : "categories"}.
          Items that share a category keep their old name at the start of each entry's note.
        </div>
        <div className="divide-y divide-line">
          {proposal.map((p) => {
            const r = rows[p.subcategory_id];
            if (!r) return null;
            return (
              <div key={p.subcategory_id} className="grid gap-2 py-2.5 sm:grid-cols-[1fr_1.2fr] sm:items-center">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{p.item}</div>
                  <div className="text-xs text-dim">{p.section} · {p.txns} {p.txns === 1 ? "transaction" : "transactions"}</div>
                </div>
                <div className="space-y-1.5">
                  <Select
                    value={r.category_id ?? NEW}
                    onChange={(e) => e.target.value === NEW
                      ? set(p.subcategory_id, { category_id: null, new_name: r.new_name ?? p.item })
                      : set(p.subcategory_id, { category_id: Number(e.target.value), new_name: null })}
                  >
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.is_investment ? " (investment)" : ""}</option>)}
                    <option value={NEW}>New category…</option>
                  </Select>
                  {r.category_id === null && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <Input className="min-w-0 flex-1" value={r.new_name ?? ""} onChange={(e) => set(p.subcategory_id, { new_name: e.target.value })} />
                      <label className="flex items-center gap-1.5 text-xs text-dim">
                        <input type="checkbox" checked={r.is_investment} onChange={(e) => set(p.subcategory_id, { is_investment: e.target.checked })} />
                        Investment
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-dim">
                        <input type="checkbox" checked={r.archived} onChange={(e) => set(p.subcategory_id, { archived: e.target.checked })} />
                        {YEAR} only
                      </label>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <div className={cardTitle}>2. Dry run</div>
        <div className={hint}>Builds the copy, checks it against classic {YEAR}, and throws it away. Nothing is saved.</div>
        <Button onClick={dryRun} disabled={dry.isPending}>{dry.isPending ? "Running…" : "Dry run"}</Button>
        {dry.isError && <p className="mt-2 text-sm" style={{ color: "var(--neg)" }}>{errorDetail(dry.error) ?? "Dry run failed"}</p>}
        {dry.data && <Result result={dry.data} />}
      </div>

      <div className={card}>
        <div className={cardTitle}>3. Copy {YEAR}</div>
        <div className={hint}>Saves the copy only if every check matches. Classic {YEAR} stays the one the app opens.</div>
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={backedUp} onChange={(e) => setBackedUp(e.target.checked)} />
          I've made a database backup (a Neon branch)
        </label>
        <Button onClick={() => actions.run.mutate(list)} disabled={!backedUp || tested !== key || actions.run.isPending}>
          {actions.run.isPending ? "Copying…" : `Copy ${YEAR}`}
        </Button>
        {tested !== key && <p className="mt-2 text-xs text-dim">Run a dry run that matches with this sheet first.</p>}
        {actions.run.isError && <p className="mt-2 text-sm" style={{ color: "var(--neg)" }}>{errorDetail(actions.run.error) ?? "Copy failed"}</p>}
      </div>
    </>
  );
}

function CopyPanel({ liveVersion, result, actions }: {
  liveVersion: 1 | 2; result?: MigrateResult; actions: ReturnType<typeof useMigrateActions>;
}) {
  const { pickVersion } = useApp();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const open = (v: 1 | 2) => { pickVersion(YEAR, v); navigate("/dashboard"); };

  return (
    <>
      <div className={card}>
        <div className={cardTitle}>New {YEAR} is ready</div>
        <div className={hint}>
          The app opens on {liveVersion === 2 ? "new" : "classic"} {YEAR}. Use the Classic / New switch next to the year to
          look at either one.
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => open(2)}>Open new {YEAR}</Button>
          {liveVersion === 1 ? (
            <Button variant="outline" onClick={() => actions.setLive.mutate(2)} disabled={actions.setLive.isPending}>Make new {YEAR} the main copy</Button>
          ) : (
            <Button variant="outline" onClick={() => actions.setLive.mutate(1)} disabled={actions.setLive.isPending}>Make classic {YEAR} the main copy</Button>
          )}
        </div>
      </div>

      <div className={card}>
        <div className={cardTitle}>Check against classic {YEAR}</div>
        {result ? <Result result={result} /> : <div className="text-sm text-dim">Checking…</div>}
      </div>

      <div className={card}>
        <div className={cardTitle}>Roll back or re-sync</div>
        <div className={hint}>
          Roll back deletes the new copy and the categories it created that nothing else uses. Classic {YEAR} becomes the
          main copy again. To pick up transactions added to classic {YEAR} since the copy, roll back and copy again with the
          same sheet.
          {result && result.verify.logged_in_new > 0 && ` ${result.verify.logged_in_new} entries you logged in new ${YEAR} would be lost.`}
        </div>
        {confirm ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => actions.rollback.mutate(undefined, { onSuccess: () => setConfirm(false) })} disabled={actions.rollback.isPending}>
              Yes, delete new {YEAR}
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
          </div>
        ) : (
          <Button variant="outline" onClick={() => setConfirm(true)}>Roll back</Button>
        )}
      </div>
    </>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return ok ? <Check size={15} style={{ color: "var(--pos)" }} /> : <X size={15} style={{ color: "var(--neg)" }} />;
}

function Result({ result }: { result: MigrateResult }) {
  const { verify, summary } = result;
  const count = (label: string) => label.endsWith("copied");
  return (
    <div className="mt-3.5 space-y-3.5">
      <div className="text-sm font-bold" style={{ color: verify.ok ? "var(--pos)" : "var(--neg)" }}>
        {verify.ok ? "Everything matches classic " + YEAR : `${verify.problems.length} problems`}
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-dim">
          <tr><th className="py-1 font-medium" /><th className="py-1 text-right font-medium">Classic</th><th className="py-1 text-right font-medium">New</th><th className="w-6" /></tr>
        </thead>
        <tbody className="num">
          {verify.checks.map((c) => (
            <tr key={c.label} className="border-t border-line">
              <td className="py-1.5 font-sans">{c.label}</td>
              <td className="py-1.5 text-right">{count(c.label) ? c.classic : money(c.classic)}</td>
              <td className="py-1.5 text-right">{count(c.label) ? c.new : money(c.new)}</td>
              <td className="py-1.5 pl-2"><Mark ok={c.ok} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {verify.problems.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm" style={{ color: "var(--neg)" }}>
          {verify.problems.slice(0, 20).map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-bold">By month</summary>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-dim">
            <tr><th className="py-1 font-medium">Month</th><th className="py-1 text-right font-medium">Spent</th><th className="py-1 text-right font-medium">Invested</th><th className="py-1 text-right font-medium">Budget</th><th className="py-1 text-right font-medium">Income</th></tr>
          </thead>
          <tbody className="num">
            {verify.months.map((m) => (
              <tr key={m.month} className="border-t border-line">
                <td className="py-1.5 font-sans">{MONTH_SHORT[m.month - 1]}</td>
                {[m.spent, m.invested, m.budget, m.income].map((c, i) => (
                  <td key={i} className="py-1.5 text-right" style={c.ok ? undefined : { color: "var(--neg)" }}>{money(c.new)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <details>
        <summary className="cursor-pointer text-sm font-bold">By category ({summary.categories.length})</summary>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-dim">
            <tr><th className="py-1 font-medium">Category</th><th className="py-1 text-right font-medium">Entries</th><th className="py-1 text-right font-medium">Spent</th><th className="py-1 text-right font-medium">Budget</th></tr>
          </thead>
          <tbody className="num">
            {summary.categories.map((c) => (
              <tr key={c.category_id} className="border-t border-line">
                <td className="py-1.5 font-sans">
                  {c.name}
                  {(c.new || c.is_investment || c.archived) && (
                    <span className="ml-1.5 text-xs text-dim">
                      {[c.new && "new", c.is_investment && "investment", c.archived && `${YEAR} only`].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right">{c.entries}</td>
                <td className="py-1.5 text-right">{money(c.spent)}</td>
                <td className="py-1.5 text-right">{money(c.budget)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 text-xs text-dim">Income: {summary.income_entries} entries, {money(summary.income)}</div>
      </details>
    </div>
  );
}

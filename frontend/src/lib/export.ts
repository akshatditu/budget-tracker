/** Client-side table export: CSV (no dependency) and .xlsx (write-excel-file, lazy-loaded
 *  so it only ships when someone actually exports). Numbers stay numeric in both. */

export type ExportCell = string | number;
export interface ExportTable {
  header: string[];
  rows: ExportCell[][];
  /** Optional trailing row (e.g. totals), bolded in Excel. */
  footer?: ExportCell[];
  /** Header indexes holding money values — formatted `#,##0.00` in Excel. */
  moneyCols: number[];
}

const download = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const csvCell = (v: ExportCell) => {
  const s = typeof v === "number" ? String(Math.round(v * 100) / 100) : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCsv(t: ExportTable, fileName: string) {
  const lines = [t.header, ...t.rows, ...(t.footer ? [t.footer] : [])].map((r) => r.map(csvCell).join(","));
  // BOM so Excel opens UTF-8 (₹, accents) correctly.
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${fileName}.csv`);
}

export async function exportXlsx(t: ExportTable, fileName: string, sheet = "Sheet1") {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const cell = (v: ExportCell, i: number, bold = false) => ({
    value: v,
    ...(typeof v === "number" && t.moneyCols.includes(i) ? { format: "#,##0.00" } : {}),
    ...(bold ? { fontWeight: "bold" as const } : {}),
  });
  const data = [
    t.header.map((h) => ({ value: h, fontWeight: "bold" as const })),
    ...t.rows.map((r) => r.map((v, i) => cell(v, i))),
    ...(t.footer ? [t.footer.map((v, i) => cell(v, i, true))] : []),
  ];
  const columns = t.header.map((_, i) => ({ width: t.moneyCols.includes(i) ? 14 : i === 0 ? 28 : 16 }));
  const blob = await writeXlsxFile(data, { columns, sheet, stickyRowsCount: 1 }).toBlob();
  download(blob, `${fileName}.xlsx`);
}

/** "March 2026" + "All categories" → "march-2026_all-categories" */
export const slug = (...parts: string[]) =>
  parts.map((p) => p.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).join("_");

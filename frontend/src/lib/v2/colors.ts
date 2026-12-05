/** Preset category colours. One pick sets both the icon colour and its soft tile
 *  background (a tint of the same colour), which reads well in light and dark themes.
 *  The key is what the API stores, so never rename a key once shipped. */
export const COLORS: { key: string; label: string; hex: string }[] = [
  { key: "teal", label: "Teal", hex: "#0f9d8f" },
  { key: "green", label: "Green", hex: "#16a34a" },
  { key: "lime", label: "Lime", hex: "#65a30d" },
  { key: "amber", label: "Amber", hex: "#d97706" },
  { key: "orange", label: "Orange", hex: "#ea580c" },
  { key: "red", label: "Red", hex: "#dc2626" },
  { key: "pink", label: "Pink", hex: "#db2777" },
  { key: "purple", label: "Purple", hex: "#7c3aed" },
  { key: "indigo", label: "Indigo", hex: "#4f46e5" },
  { key: "blue", label: "Blue", hex: "#2563eb" },
  { key: "sky", label: "Sky", hex: "#0284c7" },
  { key: "slate", label: "Slate", hex: "#64748b" },
];

const BY_KEY = Object.fromEntries(COLORS.map((c) => [c.key, c.hex]));

export const colorHex = (key: string): string => BY_KEY[key] ?? BY_KEY.slate;
/** Soft tile background for a colour key. */
export const colorSoft = (key: string): string => `color-mix(in srgb, ${colorHex(key)} 16%, transparent)`;

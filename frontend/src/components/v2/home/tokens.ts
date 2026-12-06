/* Design tokens for the Home tabs, built on the theme's variables so light and
   dark both work. "over" is the design's burnt orange, "under" its deep teal. */
export const C = {
  over: "color-mix(in srgb, var(--warn) 72%, var(--text))",
  overBar: "var(--warn)",
  overSoft: "color-mix(in srgb, var(--warn) 14%, var(--surface))",
  under: "color-mix(in srgb, var(--accent) 72%, var(--text))",
  track: "color-mix(in srgb, var(--accent) 9%, var(--surface2))",
  soft: "var(--surface2)",
  divider: "color-mix(in srgb, var(--border) 70%, transparent)",
  violet: "var(--violet)",
  violetSoft: "color-mix(in srgb, var(--violet) 14%, var(--surface))",
  violetText: "color-mix(in srgb, var(--violet) 75%, var(--text))",
};
export const CARD = "rounded-[20px] border border-line bg-surface p-[18px] lg:rounded-[22px] lg:p-6";
export const H2 = "text-[16px] font-extrabold lg:text-[17px]";

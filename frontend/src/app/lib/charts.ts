/** Height tiers of the charts (px). */
export const CHART_HEIGHT = {
  /** Sparkline / mini widget (no axis). */
  sparkline: 40,
  /** Small embedded chart. */
  sm: 200,
  /** Dashboard card standard. */
  md: 280,
  /** Mid-large chart (between md and lg) — laporan analytics blok 320px. */
  mlg: 320,
  /** Dedicated chart section. */
  lg: 360,
  /** Full-page hero chart. */
  xl: 440,
} as const;

/** Date labels under a bar chart (px), on top of the chart's own height. */
export const CHART_AXIS_PX = 22;

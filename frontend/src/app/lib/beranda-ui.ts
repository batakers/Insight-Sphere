/**
 * Beranda class tokens (Ritma, R6)
 * =================================
 * Class strings for the Beranda boards (desktop, tablet, phone, and the
 * "Keadaan layar" board), built only on the Ritma Tailwind tokens from
 * `src/styles/theme.css`. Like `nav.ts` for the shell: components compose
 * these instead of repeating raw values.
 *
 * Breakpoints follow R2: phone < 768 px, tablet 768-1279 px (the sidebar
 * appears at 1024 px, so the side-by-side board needs 1280 px), desktop from
 * 1280 px.
 */
import type { HeatTier } from "./beranda-view";

export const BERANDA = {
  /** Page column: header, error note, KPI row, boards. */
  page: "flex flex-col gap-3 pb-4 md:gap-3.5",

  /* ---------- Header ---------- */
  header: "flex flex-wrap items-end justify-between gap-3 md:gap-4",
  /** Greeting: Bricolage 800, 24 px on phones, 28 px from tablet up (SPEC 4.11). */
  greeting: "font-display text-display-md font-extrabold md:text-number-kpi md:leading-[1.1]",
  greetingName: "text-text-display",
  facts: "mt-1 text-small text-text-secondary tabular-nums md:mt-1.5 md:text-body",
  headerTools: "flex flex-wrap items-center gap-2",
  chip: "rounded-full bg-bg-muted px-3 py-1.5 text-caption text-text-primary",
  /** Outline pill (Unduh laporan, Coba lagi, row actions): 44 px touch target. */
  outlineButton:
    "pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full " +
    "border border-border-control bg-bg-panel px-4 text-small font-medium text-text-primary " +
    "hover:bg-bg-muted",

  /* ---------- States ---------- */
  errorNote: "flex items-center gap-3 rounded-2xl bg-danger-bg py-2.5 pr-3 pl-4 text-body text-text-primary",
  errorDot: "size-2 shrink-0 rounded-full bg-danger-text",
  /** Old numbers while a retry runs: dimmed and not clickable. */
  stale: "pointer-events-none opacity-55 transition-opacity",
  refreshing: "flex items-center gap-2 rounded-full bg-bg-muted px-3 py-1.5 text-caption text-text-primary",
  refreshingDot: "size-2 rounded-full bg-action-ink ring-3 ring-brand-lime",
  skeletonBlock: "block rounded-lg bg-bg-muted motion-safe:animate-pulse",

  /* ---------- Cards ---------- */
  card: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel",
  cardPad: "p-4 md:p-5",
  cardHead: "flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5",
  /** Card title: Bricolage 800, 18 px on phones, 24 px from tablet up, with the lime square. */
  cardTitle: "flex items-center gap-2.5 font-display text-title font-extrabold md:text-display-md",
  titleMark: "size-3 shrink-0 rounded-xs bg-brand-lime",
  cardNote: "mt-0.5 text-small text-text-secondary",
  legend: "flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-strong",
  legendItem: "flex items-center gap-1.5",

  /* ---------- KPI ---------- */
  kpiGrid: "grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fit,minmax(176px,1fr))] md:gap-3.5",
  kpi: "flex min-w-0 flex-col gap-2 rounded-3xl border border-border-panel bg-bg-panel p-3.5 md:gap-2.5 md:p-4.5",
  kpiHead: "flex items-center justify-between gap-2",
  kpiTitle: "text-small font-medium text-text-strong",
  kpiIcon: "flex size-7 shrink-0 items-center justify-center rounded-lg md:size-8",
  /** KPI number: Geist 500, 24 px on phones, 28 px from tablet up. */
  kpiValue: "text-display-md font-medium tabular-nums md:text-number-kpi",
  kpiUnit: "text-body-lg font-normal text-text-secondary md:text-title",
  kpiSub: "flex flex-wrap items-center gap-1.5 text-caption text-text-secondary md:gap-2 md:text-small",
  deltaUp: "rounded-full bg-brand-lime px-2 py-0.5 text-on-lime tabular-nums",
  deltaMuted: "rounded-full bg-bg-muted px-2 py-0.5 text-text-strong tabular-nums",

  /* ---------- Boards grid ---------- */
  /**
   * Phone: one column, "Perlu ditangani" first. Tablet: heatmap across, then
   * "Perlu ditangani" left and chart + top sellers right. Desktop (1280 px+):
   * heatmap and chart 2/3, the lists 1/3, each column without a gap: the
   * flexible middle row takes the difference in height.
   */
  boards: "grid grid-cols-1 items-start gap-3 md:grid-cols-2 md:gap-3.5 xl:grid-cols-3 xl:grid-rows-[auto_1fr_auto]",
  slotHeat: "order-2 md:order-none md:col-span-2 md:row-start-1 xl:col-start-1 xl:row-start-1",
  slotAttention:
    "order-1 md:order-none md:col-start-1 md:row-span-2 md:row-start-2 xl:col-start-3 xl:row-start-1",
  slotHourly: "order-3 md:order-none md:col-start-2 md:row-start-2 xl:col-span-2 xl:col-start-1 xl:row-span-2",
  slotTop: "order-4 md:order-none md:col-start-2 md:row-start-3 xl:col-start-3",

  /* ---------- Heatmap ---------- */
  heatTable: "w-full min-w-160 border-separate border-spacing-0 text-small",
  heatTh: "px-1 py-1 text-caption font-normal text-text-secondary",
  heatCell: "border-b border-border-divider px-1 py-0.75",
  heatTodayPill: "rounded-full bg-action-ink px-2.5 py-1 font-medium text-on-ink",
  heatChip: "block rounded-full py-1.25 text-center tabular-nums",
  heatDot: "block size-2.5 rounded-xs",
} as const;

/**
 * Heatmap chip fill per tier (SPEC 4.11): grey, amber, red with ▾, muted (not
 * judged: "baru", usual Rp 0, or under the money floor), none dashed.
 */
export const HEAT_CHIP: Record<HeatTier, string> = {
  ok: "bg-bg-readonly text-text-strong",
  warn: "bg-warning-bg font-medium text-warning-text",
  bad: "bg-danger-bg font-medium text-danger-text",
  muted: "bg-bg-muted text-text-strong",
  none: "text-text-secondary outline-[1.5px] outline-dashed outline-border-input -outline-offset-[1.5px]",
};

/** The running day: dashed outline (period not finished). */
export const HEAT_TODAY = "outline-[1.5px] outline-dashed outline-text-display -outline-offset-1";

/** Phone dot strip: same tiers as small squares; red is a ▾ mark, not only a color. */
export const HEAT_DOT: Record<HeatTier, string> = {
  ok: "bg-border-panel",
  warn: "bg-warning-text",
  bad: "flex items-center justify-center overflow-visible text-display-md leading-none text-danger-text",
  muted: "bg-bg-muted outline outline-border-input -outline-offset-1",
  none: "outline-[1.5px] outline-dashed outline-border-input -outline-offset-[1.5px]",
};

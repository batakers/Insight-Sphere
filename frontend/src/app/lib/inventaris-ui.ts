/**
 * Inventaris class tokens (Ritma, R8)
 * ===================================
 * Class strings for the Inventaris board (desktop, tablet, phone, and the
 * "Keadaan layar" states), built only on the Ritma Tailwind tokens from
 * `src/styles/theme.css`, like `beranda-ui.ts` for Beranda.
 *
 * Breakpoints follow R2: phone < 768 px (product list, full-screen detail
 * sheet), tablet 768-1279 px (table scrolling sideways with a sticky first
 * column, detail as a right sheet; the sidebar appears at 1024 px), and from
 * 1280 px the detail panel sits beside the table. Hover styles use Tailwind's
 * `hover:`, which only applies on devices that can hover; presses use the
 * `pressable` utility.
 */
import type { CellState, ProblemState } from "./inventaris-view";

export const INVENTARIS = {
  /** Page column; from 1280 px the detail panel sits on the right. */
  page: "flex flex-col gap-3 pb-4 md:gap-3.5",
  layout: "grid grid-cols-1 items-start gap-4",
  /** Only while a product is open on a wide screen. */
  layoutWithPanel: "xl:grid-cols-[minmax(0,1fr)_22rem]",
  main: "flex min-w-0 flex-col gap-3 md:gap-3.5",

  /* ---------- Header ---------- */
  header: "flex flex-wrap items-end justify-between gap-3 md:gap-4",
  /** Page title: Bricolage 800, 28 px on phones, 36 px from tablet up. */
  title: "font-display text-number-kpi font-extrabold md:text-display-lg",
  facts: "mt-1 text-small text-text-secondary tabular-nums md:mt-1.5 md:text-body",
  /** Tappable partial-value fact: the hit area grows to 44 px without moving the line. */
  factsPartial:
    "relative cursor-pointer rounded-xs text-left underline decoration-dotted decoration-border-input underline-offset-4 " +
    "outline-none focus-visible:outline-2 focus-visible:outline-focus-ring after:absolute after:inset-x-0 after:-inset-y-3.5",
  factsTip: "mt-1 text-caption text-text-secondary",
  headerTools: "flex flex-wrap items-center gap-2",
  chip: "rounded-full bg-bg-muted px-3 py-1.5 text-caption text-text-primary",
  refreshing: "flex items-center gap-2 rounded-full bg-bg-muted px-3 py-1.5 text-caption text-text-primary",
  refreshingDot: "size-2 rounded-full bg-action-ink ring-3 ring-brand-lime",

  /* ---------- Tabs (underline, with counts) ---------- */
  tabs: "flex gap-5.5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--ritma-border-divider)] no-scrollbar",
  tabList: "flex shrink-0 gap-5.5",
  tab:
    "pressable flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-0.5 text-body whitespace-nowrap " +
    "border-transparent text-text-strong hover:text-text-primary",
  tabActive: "border-action-ink font-medium text-text-primary",
  tabCount: "font-normal text-text-secondary tabular-nums",

  /* ---------- Filter row ---------- */
  filters: "flex flex-wrap items-center gap-2",
  /** Full row on phones; from 768 px it shares the row with the pills. */
  search:
    "flex h-11 min-w-0 flex-[1_1_100%] items-center gap-2 rounded-full border border-border-input bg-bg-field px-3.5 " +
    "text-text-strong focus-within:outline-2 focus-within:outline-focus-ring md:max-w-72 md:flex-[1_1_14rem]",
  searchInput:
    "min-w-0 flex-1 border-0 bg-transparent text-body text-text-primary outline-none " +
    "placeholder:text-text-secondary [&::-webkit-search-cancel-button]:hidden",
  /** Pill around a native select: the phone gets its own picker. */
  /**
   * Kategori and Urut share a row on a 375 px phone when they fit and wrap
   * otherwise; a long category name truncates instead of widening the page.
   */
  selectPill:
    "relative flex h-11 min-w-0 max-w-full flex-[1_1_9.5rem] items-center gap-1 rounded-full border border-border-control " +
    "bg-bg-field pr-8 pl-3 text-body text-text-primary focus-within:outline-2 focus-within:outline-focus-ring " +
    "hover:bg-bg-muted md:flex-none md:gap-1.5 md:pr-9 md:pl-3.5",
  selectLabel: "shrink-0 text-text-secondary",
  select:
    "min-w-0 flex-1 cursor-pointer self-stretch appearance-none truncate border-0 bg-transparent text-body text-text-primary outline-none",
  selectIcon: "pointer-events-none absolute right-2.5 size-3.5 text-text-strong md:right-3",
  legend: "flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-strong xl:ml-auto xl:w-auto",
  legendItem: "flex items-center gap-1.5 tabular-nums",

  /* ---------- Card, table, list ---------- */
  card: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel px-2 pt-2 pb-3 md:px-4",
  /**
   * Sideways scroll inside the card only; the page never scrolls sideways.
   * `relative` keeps the screen-reader words (absolute) inside the clip.
   */
  scroller: "relative overflow-x-auto overscroll-x-contain",
  /** Branch columns are a fixed width; the product column takes the rest. */
  table: "w-full border-separate border-spacing-0 text-body",
  th: "border-b border-border-divider px-1 py-2 align-bottom text-micro font-normal leading-tight text-text-secondary",
  thProduct: "w-full min-w-48 pl-2 text-left",
  thNumber: "w-14 min-w-14 text-right hyphens-manual",
  /** First column stays while the branches scroll sideways (tablet). */
  sticky: "sticky left-0 bg-bg-panel",
  stickySelected: "bg-bg-muted",
  td: "border-b border-border-divider px-1 py-1.5 text-right align-middle tabular-nums whitespace-nowrap",
  tdProduct: "border-b border-border-divider py-1 pr-2 pl-1 text-left align-middle font-normal",
  row: "cursor-pointer hover:bg-bg-readonly",
  rowSelected: "bg-bg-muted hover:bg-bg-muted",
  rowButton:
    "pressable flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left outline-none " +
    "focus-visible:outline-2 focus-visible:outline-focus-ring",
  thumb: "size-7 shrink-0 rounded-lg bg-bg-muted object-cover",
  productName: "block font-medium leading-tight text-text-primary",
  productSub: "mt-0.5 block text-caption text-text-secondary tabular-nums",
  totalCell: "font-medium",

  /** Phone list (< 768 px). */
  list: "flex flex-col",
  listItem:
    "pressable flex min-h-14 w-full flex-col gap-1.5 border-b border-border-divider px-2 py-3 text-left last:border-b-0 " +
    "outline-none focus-visible:outline-2 focus-visible:outline-focus-ring hover:bg-bg-readonly",
  listHead: "flex items-start justify-between gap-3",
  listTotal: "shrink-0 text-body-lg font-medium tabular-nums",
  listChips: "flex flex-wrap gap-1.5",

  /* ---------- Pagination ---------- */
  pager: "mt-2.5 flex flex-wrap items-center justify-between gap-3 px-1",
  pagerFacts: "text-small text-text-secondary tabular-nums",
  pagerButtons: "flex gap-2",

  /** Outline pill (Coba lagi, Hapus filter, pages): 44 px touch target. */
  outlineButton:
    "pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full " +
    "border border-border-control bg-bg-panel px-4 text-small font-medium text-text-primary " +
    "hover:bg-bg-muted disabled:pointer-events-none disabled:opacity-50",

  /* ---------- Detail panel ---------- */
  aside:
    "sticky top-2 flex max-h-[calc(100dvh-7rem)] min-w-0 flex-col overflow-hidden rounded-3xl border border-border-panel bg-bg-panel",
  panelScroll: "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5",
  panelHead: "flex items-start justify-between gap-2.5",
  panelTitle: "text-title font-medium",
  panelMeta: "mt-1 text-small text-text-secondary tabular-nums",
  panelSku: "font-mono text-mono",
  close:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted text-text-primary " +
    "hover:bg-border-control",
  photo: "h-36 w-full rounded-2xl bg-bg-muted object-cover",
  chips: "flex flex-wrap gap-1.5",
  stateChip: "rounded-full px-2.5 py-1 text-caption",
  boxes: "grid grid-cols-2 gap-2",
  box: "rounded-2xl border border-border-divider bg-bg-nested px-3 py-2.5",
  boxLabel: "text-caption text-text-secondary",
  boxValue: "mt-0.5 text-body-lg font-medium tabular-nums",
  boxSub: "mt-0.5 text-caption text-text-secondary tabular-nums",
  sectionLabel: "text-caption text-text-secondary",
  branchList: "flex flex-col",
  branchRow: "flex min-h-11 items-center justify-between gap-3 border-b border-border-divider py-2 last:border-b-0",
  branchName: "min-w-0 text-body",
  branchLimits: "block text-caption text-text-secondary tabular-nums",
  branchStock: "flex shrink-0 items-center gap-2",

  /** Bottom of the panel (board): stays there when the detail is short. */
  panelActions: "mt-auto flex flex-wrap gap-2",
  /** "Tersimpan": the server confirmed it. */
  saved: "m-0 flex items-center gap-2.5 text-small text-text-primary",
  savedIcon: "flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-lime text-on-lime",

  /* ---------- Barang baru / Ubah barang ---------- */
  formPair: "grid grid-cols-2 items-start gap-3",
  startStock: "flex w-32 shrink-0 items-center gap-2",

  /* ---------- Sheet below 1280 px ---------- */
  overlay:
    "fixed inset-0 bg-on-lime/40 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
  /** Full screen on phones (with all safe-area insets), a right sheet on tablets. */
  sheet:
    "fixed inset-0 flex flex-col bg-bg-panel text-text-primary outline-none " +
    "pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] " +
    "pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] " +
    "md:left-auto md:w-[min(26rem,100vw)] md:border-l md:border-border-panel md:pl-0 md:shadow-e3 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 md:data-[state=open]:slide-in-from-right-8 " +
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-120",

  /* ---------- States ---------- */
  errorNote: "flex items-center gap-3 rounded-2xl bg-danger-bg py-2.5 pr-3 pl-4 text-body text-text-primary",
  errorDot: "size-2 shrink-0 rounded-full bg-danger-text",
  /** Old rows while a retry runs: dimmed and not clickable. */
  stale: "pointer-events-none opacity-55 transition-opacity",
  skeletonBlock: "block rounded-lg bg-bg-muted motion-safe:animate-pulse",
  empty: "flex flex-col items-center gap-3 px-4 py-12 text-center",
  emptyTitle: "text-body-lg font-medium",
  emptyDetail: "text-small text-text-secondary",
} as const;

/**
 * Cell number pill per state. Colour only for problems, and never colour only
 * (SPEC 4.11): habis and kritis also carry ▾ (`cellMark`), habis a ring, and
 * pesan ulang a filled pill, so the three differ in shape as well.
 */
export const CELL_PILL: Record<CellState, string> = {
  habis: "bg-danger-bg font-medium text-danger-text ring-1 ring-inset ring-danger-text",
  kritis: "bg-warning-bg font-medium text-warning-text",
  pesan_ulang: "bg-bg-muted text-text-strong",
  aman: "text-text-primary",
  none: "text-text-secondary",
};

/** Number pill base: same width per column so the digits line up. */
export const CELL_PILL_BASE = "inline-flex min-w-8.5 items-center justify-end gap-0.5 rounded-full px-1.5 py-1 tabular-nums";

/** The ▾ in habis and kritis pills. */
export const CELL_MARK = "text-micro leading-none";

/** Legend swatch: the cell pill in small, with the same mark. */
export const LEGEND_SWATCH = "inline-flex size-4.5 shrink-0 items-center justify-center rounded-full text-micro leading-none";

export const STATE_CHIP: Record<ProblemState, string> = {
  habis: "bg-danger-bg text-danger-text",
  kritis: "bg-warning-bg text-warning-text",
  pesan_ulang: "bg-bg-muted text-text-primary",
};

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

  /* ---------- Tabs (underline, with counts) ---------- */
  tabs: "flex gap-5.5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--ritma-border-divider)] no-scrollbar",
  /** Layanan, beside the tabs: services have no stock, so they have their own list. */
  tabLink: "pressable flex min-h-11 shrink-0 items-center px-0.5 text-body whitespace-nowrap text-text-strong hover:text-text-primary",
  tabCount: "font-normal text-text-secondary tabular-nums",

  /* ---------- Filter row ---------- */
  filters: "flex flex-wrap items-center gap-2",
  legend: "flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-strong xl:ml-auto xl:w-auto",
  legendItem: "flex items-center gap-1.5 tabular-nums",

  /* ---------- Card, table, list ---------- */
  thProduct: "w-full min-w-48",
  thNumber: "w-20 min-w-20 px-1 whitespace-normal",
  /** First column stays while the branches scroll sideways (tablet). */
  sticky: "sticky left-0 bg-bg-panel",
  stickySelected: "bg-bg-muted",
  td: "px-1 py-1.5 text-right tabular-nums whitespace-nowrap",
  tdProduct: "border-b border-border-divider py-1 pr-2 pl-1 text-left align-middle font-normal",
  row: "cursor-pointer hover:bg-bg-readonly",
  rowSelected: "bg-bg-muted hover:bg-bg-muted",
  rowButton:
    "pressable flex min-h-11 w-full items-center gap-2 rounded-xl px-1 text-left outline-none " +
    "focus-visible:outline-2 focus-visible:outline-focus-ring",
  thumb: "size-7 shrink-0 rounded-lg bg-bg-muted object-cover",
  productName: "block font-medium leading-tight text-text-primary",
  productSub: "mt-0.5 block text-caption text-text-secondary tabular-nums",

  /** Phone list (< 768 px). */
  list: "flex flex-col",
  listItem:
    "pressable flex min-h-14 w-full flex-col gap-1.5 border-b border-border-divider px-2 py-3 text-left last:border-b-0 " +
    "outline-none focus-visible:outline-2 focus-visible:outline-focus-ring hover:bg-bg-readonly",
  listHead: "flex items-start justify-between gap-3",
  listTotal: "shrink-0 text-body-lg font-medium tabular-nums",

  /* ---------- Detail panel ---------- */
  panelSku: "font-mono text-mono",
  photo: "h-36 w-full rounded-2xl bg-bg-muted object-cover",
  chips: "flex flex-wrap gap-1.5",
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

  /* ---------- Barang baru / Ubah barang ---------- */
  formPair: "grid grid-cols-2 items-start gap-3",
  startStock: "flex w-32 shrink-0 items-center gap-2",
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

export const STATE_BADGE = {
  habis: "danger",
  kritis: "warning",
  pesan_ulang: "muted",
} as const satisfies Record<ProblemState, string>;

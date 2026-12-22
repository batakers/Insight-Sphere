/**
 * Pengguna class tokens (Ritma, SPEC 7 Tahap 2)
 * =============================================
 * Class strings for the Pengguna board (desktop) and the phone pattern of
 * "Transaksi HP" (list rows, a tab pill, a bottom sheet), built only on the
 * Ritma Tailwind tokens from `src/styles/theme.css`, like `inventaris-ui.ts`.
 *
 * Breakpoints follow R2: phone < 768 px (account list, tab pill, detail as a
 * bottom sheet), tablet 768-1279 px (table, scrolling sideways inside its card
 * when it must; detail as a right sheet; the sidebar appears at 1024 px), and
 * from 1280 px the detail panel sits beside the table. Hover styles use
 * Tailwind's `hover:`, which only applies on devices that can hover; presses
 * use the `pressable` utility. Touch targets are 44 px.
 */

/** Keyboard focus ring (charcoal, lime in dark mode). */
const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export const PENGGUNA = {
  /** Page column; from 1280 px the detail panel sits on the right. */
  page: "flex flex-col gap-3 pb-4 md:gap-3.5",
  layout: "grid grid-cols-1 items-start gap-4",
  /** Only while an account is open on a wide screen (board: 340 px panel). */
  layoutWithPanel: "xl:grid-cols-[minmax(0,1fr)_22rem]",
  main: "flex min-w-0 flex-col gap-3 md:gap-3.5",

  /* ---------- Header ---------- */
  header: "flex flex-wrap items-end justify-between gap-3 md:gap-4",
  /** "Pengguna": Bricolage 800, 24 px on phones, 36 px from tablet up. */
  title: "m-0 font-display text-display-md font-extrabold md:text-display-lg",
  facts: "mt-1 mb-0 text-small text-text-secondary tabular-nums md:mt-1.5 md:text-body",
  headerTools: "flex flex-wrap items-center gap-2",
  chip: "rounded-full bg-bg-muted px-3 py-1.5 text-caption text-text-primary",
  refreshing: "flex items-center gap-2 rounded-full bg-bg-muted px-3 py-1.5 text-caption text-text-primary",
  refreshingDot: "size-2 rounded-full bg-action-ink ring-3 ring-brand-lime",

  /* ---------- Tabs (underline, with counts) from 768 px ---------- */
  tabs: "hidden gap-5.5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--ritma-border-divider)] no-scrollbar md:flex",
  tab:
    "pressable flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-0.5 text-body whitespace-nowrap " +
    "border-transparent text-text-strong hover:text-text-primary " +
    FOCUS,
  tabActive: "border-action-ink font-medium text-text-primary",
  tabCount: "font-normal text-text-secondary tabular-nums",
  /** Phones: the tabs become one grey pill with a native picker ("Semua · 41", board HP Transaksi). */
  tabSelect:
    "relative flex h-11 min-w-0 flex-[1_1_100%] items-center rounded-full bg-bg-muted pr-9 pl-3.5 text-body " +
    "text-text-primary focus-within:outline-2 focus-within:outline-focus-ring md:hidden",

  /* ---------- Filter row ---------- */
  filters: "flex flex-wrap items-center gap-2",
  /** Full row on phones; from 768 px it shares the row with the pills. */
  search:
    "flex h-11 min-w-0 flex-[1_1_100%] items-center gap-2 rounded-full border border-border-input bg-bg-field px-3.5 " +
    "text-text-strong focus-within:outline-2 focus-within:outline-focus-ring md:max-w-60 md:flex-[0_1_13rem]",
  searchInput:
    "min-w-0 flex-1 border-0 bg-transparent text-body text-text-primary outline-none " +
    "placeholder:text-text-secondary [&::-webkit-search-cancel-button]:hidden",
  /**
   * Pill around a native select (Peran, Cabang): the phone gets its own picker.
   * Both share a row on a 375 px phone when they fit; a long branch name
   * truncates instead of widening the page.
   */
  selectPill:
    "relative flex h-11 min-w-0 max-w-full flex-[1_1_9.5rem] items-center gap-1 rounded-full border border-border-control " +
    "bg-bg-field pr-8 pl-3 text-body text-text-primary focus-within:outline-2 focus-within:outline-focus-ring " +
    "hover:bg-bg-muted md:flex-none md:gap-1.5 md:pr-9 md:pl-3.5",
  selectLabel: "shrink-0 text-text-secondary",
  select:
    "min-w-0 flex-1 cursor-pointer self-stretch appearance-none truncate border-0 bg-transparent text-body text-text-primary outline-none",
  selectIcon: "pointer-events-none absolute right-2.5 size-3.5 text-text-strong md:right-3",
  /** "3 dari 41" while a filter narrows the list. */
  filterCount: "w-full text-small text-text-secondary tabular-nums md:ml-auto md:w-auto",

  /* ---------- Card, table, list ---------- */
  card: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel px-2 pt-2 pb-3 md:px-4",
  /**
   * Sideways scroll inside the card only (tablet); the page never scrolls
   * sideways. `relative` keeps the screen-reader words inside the clip.
   */
  scroller: "relative overflow-x-auto overscroll-x-contain",
  table: "w-full min-w-150 border-separate border-spacing-0 text-body",
  th: "border-b border-border-divider px-2 py-2 text-left align-bottom text-caption font-normal text-text-secondary",
  td: "border-b border-border-divider px-2 py-1.5 align-middle",
  /** Last row has no line under it. */
  lastRow: "[&>*]:border-b-0",
  row: "cursor-pointer hover:bg-bg-readonly",
  /** Selected row: grey fill with rounded ends (board `.on`). */
  cellSelected: "border-transparent bg-bg-muted first:rounded-l-xl last:rounded-r-xl",
  /** Inactive accounts read grey. */
  muted: "text-text-secondary",
  rowButton:
    "pressable flex min-h-11 w-full items-center gap-2 rounded-xl px-0.5 text-left " +
    FOCUS,
  /** Letter avatar in an outlined circle (board `.avl`). */
  avatar:
    "flex size-7.5 shrink-0 items-center justify-center rounded-full bg-bg-panel text-caption font-medium " +
    "text-action-ink ring-1 ring-inset ring-border-control",
  name: "block leading-tight",
  username: "mt-0.5 block font-mono text-micro text-text-secondary",
  inviteNote: "mt-0.5 block text-caption text-text-secondary",
  noValue: "text-text-secondary",

  /** Phone list (< 768 px). */
  list: "m-0 flex list-none flex-col p-0",
  listItem:
    "pressable flex min-h-14 w-full items-center gap-3 border-b border-border-divider px-2 py-3 text-left " +
    "hover:bg-bg-readonly " +
    FOCUS,
  listItemSelected: "bg-bg-muted hover:bg-bg-muted",
  listText: "min-w-0 flex-1",
  listMeta: "mt-0.5 block truncate text-caption text-text-secondary",
  statusTag: "shrink-0 rounded-full px-2.5 py-1 text-caption whitespace-nowrap",
  statusActive: "bg-bg-muted text-text-strong",
  /** Locked after too many wrong PINs. */
  statusLocked: "bg-danger-bg text-danger-text",
  statusInactive: "text-text-secondary ring-1 ring-inset ring-border-control",

  /* ---------- Pagination and help ---------- */
  pager: "mt-2.5 flex flex-wrap items-center justify-between gap-3 px-1",
  pagerFacts: "text-small text-text-secondary tabular-nums",
  pagerButtons: "flex gap-2",
  /** One help line under the table ("Lihat sebagai"). */
  help: "mx-1 mt-0 mb-0 text-caption leading-normal text-text-secondary",

  /* ---------- Buttons ---------- */
  /** Outline pill (Lihat sebagai, Coba lagi, Hapus filter, pages, panel actions): 44 px. */
  outlineButton:
    "pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full " +
    "border border-border-control bg-bg-panel px-4 text-small font-medium text-text-primary " +
    "hover:bg-bg-muted disabled:pointer-events-none disabled:opacity-50 " +
    FOCUS,
  /** The one charcoal button of the panel (Simpan): 46 px, board `.pri`. */
  primaryButton:
    "pressable inline-flex min-h-11.5 items-center justify-center gap-1.5 rounded-full bg-action-ink px-4.5 " +
    "text-body font-medium text-on-ink hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 " +
    FOCUS,
  /** Outline action at the bottom of the panel: 46 px, board `.btn`. */
  actionButton:
    "pressable inline-flex min-h-11.5 flex-[1_1_auto] items-center justify-center gap-1.5 rounded-full border " +
    "border-border-control bg-bg-panel px-4 text-body text-text-primary hover:bg-bg-muted " +
    "disabled:cursor-not-allowed disabled:opacity-60 " +
    FOCUS,
  /** Nonaktifkan: red text, still an outline pill (red is for problems only). */
  dangerText: "text-danger-text",
  /** Confirm deactivation: red fill. */
  dangerButton:
    "pressable inline-flex min-h-11.5 flex-[1_1_auto] items-center justify-center gap-1.5 rounded-full bg-danger-bg " +
    "px-4 text-body font-medium text-danger-text ring-1 ring-inset ring-danger-text hover:opacity-90 " +
    "disabled:cursor-not-allowed disabled:opacity-60 " +
    FOCUS,

  /* ---------- Detail panel ---------- */
  aside:
    "sticky top-2 flex max-h-[calc(100dvh-7rem)] min-w-0 flex-col overflow-hidden rounded-3xl border border-border-panel bg-bg-panel",
  panelScroll: "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5",
  panelHead: "flex items-start justify-between gap-2.5",
  identity: "flex min-w-0 items-center gap-3",
  avatarLg:
    "flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-panel text-body-lg font-medium " +
    "text-action-ink ring-1 ring-inset ring-border-control",
  panelTitle: "m-0 text-title font-medium break-words",
  panelMeta: "mt-1 mb-0 text-small text-text-secondary",
  /** Round close button (board `.x`), 44 px. */
  close:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted text-action-ink " +
    "hover:bg-border-control " +
    FOCUS,
  chips: "flex flex-wrap gap-1.5",
  chipBase: "rounded-full px-2.5 py-1 text-caption",
  /** Good status: lime behind charcoal text (SPEC 4.11). */
  chipGood: "bg-brand-lime text-on-lime",
  chipPlain: "bg-bg-muted text-text-strong",
  boxes: "flex flex-col gap-2",
  box: "flex flex-col gap-1 rounded-2xl border border-border-panel bg-bg-panel px-3.5 py-3 text-body",
  boxLabel: "m-0 text-caption text-text-secondary",
  boxValue: "m-0 break-words",
  boxMono: "m-0 font-mono text-mono break-all",
  boxHelp: "m-0 text-caption leading-snug text-text-secondary",
  /** The link to hand over: whole address, selectable. */
  shareLink: "m-0 font-mono text-mono break-all select-all",
  shareActions: "mt-1.5 mb-0.5 flex flex-wrap gap-2 [&>*]:flex-[1_1_auto]",
  /** Invite steps (board): dot and one line each. */
  steps: "m-0 flex list-none flex-col gap-2.5 rounded-2xl border border-border-panel bg-bg-panel px-3.5 py-3 text-body",
  step: "flex items-start gap-2.5",
  stepDot: "mt-1.5 size-2.5 shrink-0 rounded-full ring-1 ring-inset ring-border-control",
  stepDone: "bg-action-ink ring-action-ink",
  actions: "mt-auto flex flex-wrap gap-2",
  actionHelp: "m-0 w-full text-caption leading-snug text-text-secondary",
  confirm: "flex flex-col gap-3 rounded-2xl bg-danger-bg px-4 py-3 text-body text-text-primary",
  confirmActions: "flex flex-wrap gap-2",

  /* ---------- Edit form ---------- */
  form: "flex flex-col gap-3.5",
  label: "mb-1.5 block text-caption text-text-strong",
  /** 44 px text input (16 px on touch screens, globals.css). */
  input:
    "block h-11 w-full rounded-xl border border-border-input bg-bg-field px-3.5 text-body text-text-primary " +
    "placeholder:text-text-secondary aria-invalid:border-danger-text disabled:bg-bg-readonly disabled:text-text-strong " +
    FOCUS,
  selectField: "relative",
  selectInput:
    "block h-11 w-full cursor-pointer appearance-none rounded-xl border border-border-input bg-bg-field pr-9 pl-3.5 " +
    "text-body text-text-primary aria-invalid:border-danger-text disabled:cursor-not-allowed disabled:bg-bg-readonly " +
    "disabled:text-text-strong " +
    FOCUS,
  selectInputIcon: "pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-text-strong",
  /** Locked value (own role, branch of admin and owner): grey fill, not an input box. */
  readonly: "flex min-h-11 items-center gap-2 rounded-xl bg-bg-readonly px-3.5 text-body text-text-strong",
  fieldHelp: "mt-1.5 mb-0 text-caption leading-snug text-text-secondary",
  fieldError: "mt-1.5 mb-0 text-caption text-danger-text",
  formActions: "flex flex-wrap gap-2 [&>*]:flex-1",

  /* ---------- Messages ---------- */
  formError: "flex items-start gap-3 rounded-2xl bg-danger-bg px-4 py-2.5 text-body text-text-primary",
  /** Server-confirmed message (role="status"). */
  saved: "flex items-center gap-2.5 text-small text-text-primary",
  savedIcon: "flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-lime text-on-lime",

  /* ---------- Sheet below 1280 px ---------- */
  overlay:
    "fixed inset-0 bg-on-lime/40 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
  /**
   * Phones: a bottom sheet with rounded top corners and the home-indicator
   * inset (board HP Transaksi); its max height comes from MODAL.maxHeight in
   * the panel. Tablets: a full-height sheet from the right.
   */
  sheet:
    "fixed inset-x-0 bottom-0 flex flex-col rounded-t-[1.75rem] bg-bg-panel text-text-primary shadow-e3 outline-none " +
    "pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] " +
    "md:inset-y-0 md:right-0 md:left-auto md:w-[min(26rem,100vw)] md:max-h-none md:rounded-none md:border-l " +
    "md:border-border-panel md:pt-[env(safe-area-inset-top,0px)] md:pl-0 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-8 " +
    "data-[state=open]:duration-200 md:data-[state=open]:slide-in-from-bottom-0 md:data-[state=open]:slide-in-from-right-8 " +
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-120",

  /* ---------- States ---------- */
  errorNote: "flex flex-wrap items-center gap-3 rounded-2xl bg-danger-bg py-2.5 pr-3 pl-4 text-body text-text-primary",
  errorDot: "size-2 shrink-0 rounded-full bg-danger-text",
  /** Old rows while a retry runs: dimmed and not clickable. */
  stale: "pointer-events-none opacity-55 transition-opacity",
  skeletonBlock: "block rounded-lg bg-bg-muted motion-safe:animate-pulse",
  empty: "flex flex-col items-center gap-3 px-4 py-12 text-center",
  emptyTitle: "m-0 text-body-lg font-medium",
  emptyDetail: "m-0 text-small text-text-secondary",
} as const;

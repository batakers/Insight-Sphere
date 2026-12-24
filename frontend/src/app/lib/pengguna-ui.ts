/**
 * Pengguna class tokens (Ritma, SPEC 7 Tahap 2)
 * =============================================
 * The frame that every list page shares (Cabang, Shift & kas, Riwayat, and
 * more extend it): header, filter row, phone list, and the detail panel. The
 * controls themselves are in `components/ui/`.
 *
 * Breakpoints follow R2: phone < 768 px (account list, detail as a bottom
 * sheet), tablet 768-1279 px (table, detail as a right sheet; the sidebar
 * appears at 1024 px), and from 1280 px the detail panel sits beside the table.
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

  /* ---------- Tabs and filter row ---------- */
  tabCount: "font-normal text-text-secondary tabular-nums",
  filters: "flex flex-wrap items-center gap-2",
  /** "3 dari 41" while a filter narrows the list. */
  filterCount: "w-full text-small text-text-secondary tabular-nums md:ml-auto md:w-auto",

  /* ---------- Table and list ---------- */
  /** Inactive accounts read grey. */
  muted: "text-text-secondary",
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

  /** One help line under the table ("Lihat sebagai"). */
  help: "mx-1 mt-0 mb-0 text-caption leading-normal text-text-secondary",

  /* ---------- Buttons ---------- */
  /** Nonaktifkan: red text, still an outline pill (red is for problems only). */
  dangerText: "text-danger-text",

  /* ---------- Detail panel ---------- */
  aside:
    "sticky top-2 flex max-h-[calc(100dvh-7rem)] min-w-0 flex-col overflow-hidden rounded-3xl border border-border-panel bg-bg-panel",
  panelScroll: "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5",
  avatarLg:
    "flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-panel text-body-lg font-medium " +
    "text-action-ink ring-1 ring-inset ring-border-control",
  chips: "flex flex-wrap gap-1.5",
  boxes: "flex flex-col gap-2",
  box: "flex flex-col gap-1 rounded-2xl border border-border-panel bg-bg-panel px-3.5 py-3 text-body",
  boxLabel: "m-0 text-caption text-text-secondary",
  boxValue: "m-0 break-words",
  boxMono: "m-0 font-mono text-mono break-all",
  boxHelp: "m-0 text-caption leading-snug text-text-secondary",
  /** The link to hand over: whole address, selectable. */
  shareLink: "m-0 font-mono text-mono break-all select-all",
  shareActions: "mt-1.5 mb-0.5 flex flex-wrap gap-2 [&>*]:flex-[1_1_auto]",
  actions: "mt-auto flex flex-wrap gap-2 [&>button]:flex-auto",
  actionHelp: "m-0 w-full text-caption leading-snug text-text-secondary",
  confirm: "flex flex-col gap-3 rounded-2xl bg-danger-bg px-4 py-3 text-body text-text-primary",
  confirmActions: "flex flex-wrap gap-2 [&>button]:flex-auto",

  /* ---------- Edit form ---------- */
  form: "flex flex-col gap-3.5",
  label: "mb-1.5 block text-caption text-text-strong",
  /** Locked value (own role, branch of admin and owner): grey fill, not an input box. */
  readonly: "flex min-h-11 items-center gap-2 rounded-xl bg-bg-readonly px-3.5 text-body text-text-strong",
  fieldHelp: "mt-1.5 mb-0 text-caption leading-snug text-text-secondary",
  fieldError: "mt-1.5 mb-0 text-caption text-danger-text",
  formActions: "flex flex-wrap gap-2 [&>*]:flex-1",

  /* ---------- Messages ---------- */
  formError: "flex items-start gap-3 rounded-2xl bg-danger-bg px-4 py-2.5 text-body text-text-primary",
} as const;

/**
 * Ritma Navigation Tokens
 * =======================
 * Single source of truth untuk sidebar, bar atas, menu layar penuh,
 * tabs, stepper, breadcrumbs, dan page header.
 *
 * Architecture:
 *   - `SIDEBAR.*`      — Ritma sidebar (R2): logo, cabang, menu, status, profil
 *   - `TOPBAR.*`       — Ritma bar atas (R2): pencarian, alat, "Buka kasir"
 *   - `MENU_SHEET.*`   — Ritma menu layar penuh di bawah 1024 px (R2)
 *   - `TABS.*`         — List + trigger (3 variants: pill/underline/segmented) + content
 *   - `STEPPER.*`      — Circle + connector + label per state
 *   - `BREADCRUMB.*`   — Nav + home + link + current + separator
 *   - `PAGE_HEADER.*`  — Wrapper + iconBox (7 semantic) + title + subtitle + actions
 *
 * Usage:
 *   import { SIDEBAR, TOPBAR, MENU_SHEET, TABS, STEPPER, BREADCRUMB, PAGE_HEADER }
 *     from "@/app/lib/nav";
 */

import { SAFE_AREA } from "./layout";

/* -------------------------------------------------------------------------
 * SIDEBAR (Ritma, R2) — desktop >= 1024 px
 * Papan "Sidebar" di canvas: 248 px putih dengan satu garis kanan
 * border.panel, menu aktif berupa pil putih dengan tile ikon lime.
 * -----------------------------------------------------------------------*/
export const SIDEBAR = {
  /** Aside: bg.frame + one right line. Width comes from LAYOUT_CLASS. */
  aside:
    "flex h-full shrink-0 flex-col gap-4.5 overflow-hidden " +
    "border-r border-border-panel bg-bg-frame pt-5.5 pb-5 " +
    "transition-[width] duration-200 ease-out",

  /** Horizontal padding: expanded and collapsed. */
  padExpanded: "px-4",
  padCollapsed: "px-3",

  /** Logo link to Beranda. */
  logoLink: "flex min-h-11 shrink-0 items-center self-start rounded-full px-2",
  /** Word logo, 30 px tall. */
  logo: "h-7.5 w-auto",
  /** "ri" symbol when collapsed. */
  logoSymbol: "size-9",

  /** Branch tile: a label for one-branch accounts, a picker for admin and owner. */
  branch:
    "relative flex shrink-0 items-center gap-2.5 rounded-2xl border border-border-control " +
    "bg-bg-panel py-2 pr-2.5 pl-2 text-text-primary",
  /** Picker: the real select lies over the tile, invisible, so the phone opens its own list. */
  branchPicker:
    "hover:bg-bg-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 " +
    "has-[:focus-visible]:outline-focus-ring",
  branchPickerMini:
    "relative mx-auto rounded-xl has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 " +
    "has-[:focus-visible]:outline-focus-ring",
  branchSelect:
    "absolute inset-0 size-full min-h-11 cursor-pointer appearance-none bg-bg-panel text-text-primary opacity-0",
  /** 36 px lime tile with the store icon. */
  branchTile:
    "flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-lime text-on-lime",

  /** Scrollable menu (thin scrollbar on short screens). Small inset so the active pill's ring is not clipped. */
  nav:
    "-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-1 [scrollbar-width:thin]",

  /** Small group label (expanded). */
  groupLabel: "mt-3.5 mb-1 px-2.5 text-caption text-text-secondary",
  /** Solid line between groups when collapsed (labels are hidden). */
  groupDivider: "mx-2 my-2 border-t border-border-panel",

  /** Menu item: 44 px pill. */
  item:
    "pressable relative flex min-h-11 items-center gap-2.5 rounded-full " +
    "py-0 pr-2.5 pl-2 text-body text-text-primary",
  /** Collapsed item: icon only, centered. */
  itemCollapsed: "justify-center px-0",
  /** Active item: white pill with ring (e.1). */
  itemActive: "bg-bg-panel font-medium shadow-e1",
  /** Inactive item. Hover via Tailwind `hover:` only. */
  itemInactive: "font-normal hover:bg-bg-muted",

  /** 28 px icon tile. */
  tile: "flex size-7 shrink-0 items-center justify-center rounded-full",
  /** Active tile: lime fill behind the dark icon. */
  tileActive: "bg-brand-lime text-on-lime",
  /** Inactive tile: no fill. */
  tileInactive: "text-action-ink",

  /** Count badge at the end of a menu item. */
  badge:
    "ml-auto flex h-5.5 min-w-5.5 shrink-0 items-center justify-center rounded-full " +
    "px-1.5 text-caption font-medium tabular-nums",
  /** Badge on a collapsed item: small dot-like count on the tile. */
  badgeCollapsed:
    "absolute top-0.5 right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full " +
    "px-1 text-micro tabular-nums",
  /** Warning tone (stok kritis), SPEC 4.11. */
  badgeWarning: "bg-warning-bg text-warning-text",

  /** Bottom block: connection status and profile. */
  footer: "flex shrink-0 flex-col gap-2.5",

  /** Profile row. */
  profile: "flex items-center gap-2.5 pt-1 pr-0.5 pl-1",
  /** Profile row when collapsed: avatar above the account button. */
  profileCollapsed: "flex flex-col items-center gap-1.5",
  /** 36 px lime avatar with the initial. */
  avatar:
    "flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-lime " +
    "text-body font-medium text-on-lime",
  /** Collapsed sidebar: 44 px link around the 36 px avatar. */
  avatarLink: "flex size-11 shrink-0 items-center justify-center rounded-full",
  /** Name + "role · lihat profil" link. */
  profileLink: "flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg leading-tight",
  profileName: "block truncate text-body font-medium text-text-primary",
  profileMeta: "block truncate text-caption text-text-secondary",
} as const;

/* -------------------------------------------------------------------------
 * TOPBAR (Ritma, R2) — bar atas
 * Desktop: pencarian Ctrl K, mode gelap, bantuan, notifikasi, "Buka kasir".
 * Tablet dan HP: logo, (pencarian di tablet), Kasir, notifikasi, tombol menu.
 * -----------------------------------------------------------------------*/
export const TOPBAR = {
  /** Outer header. The safe-area top padding is added in Header.tsx. */
  bar: "shrink-0 border-b border-border-panel bg-bg-page lg:border-b-0",
  /** Inner row: 10/16 px on phones, 12/24 px on tablets, 16/32 px on desktop; sides clear the notch. */
  row:
    "flex items-center gap-2 py-2.5 md:gap-2.5 md:py-3 " +
    "lg:min-h-19 lg:justify-between lg:gap-3 lg:py-4 " +
    SAFE_AREA.page,

  /** Logo link (below 1024 px only). */
  logoLink: "mr-auto flex min-h-11 shrink-0 items-center rounded-full md:mr-0 lg:hidden",
  /** Word logo: 24 px on phones, 28 px on tablets. */
  logo: "h-6 w-auto md:h-7",

  /** Right-hand tool cluster. */
  tools: "flex shrink-0 items-center gap-2",

  /** Round 44 px outline button (dark mode, help, notifications). */
  iconButton:
    "pressable relative flex size-11 shrink-0 items-center justify-center rounded-full " +
    "border border-border-control bg-bg-panel text-action-ink hover:bg-bg-muted",

  /** Lime "Buka kasir" pill (SPEC 4.11, 19 Des 2026). */
  kasirPill:
    "pressable flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-brand-lime " +
    "px-3.5 text-body font-medium whitespace-nowrap text-on-lime hover:brightness-95 lg:pr-4.5 lg:pl-4",

  /** Dark menu button that opens the full-screen menu (below 1024 px). */
  menuButton:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full " +
    "bg-action-ink text-on-ink hover:opacity-90 lg:hidden",

  /** Search field look for the Ctrl K trigger (tablet and desktop). */
  search:
    "pressable hidden h-11 min-w-0 items-center gap-2.5 rounded-full border bg-bg-field " +
    "pr-2 pl-3.5 text-left text-body text-text-secondary " +
    "md:mx-2 md:flex md:flex-1 md:border-border-input " +
    "lg:mx-0 lg:max-w-95 lg:min-w-55 lg:border-border-control lg:hover:border-border-input",
  /** "Ctrl K" key cap. */
  kbd:
    "ml-auto shrink-0 rounded-lg bg-bg-muted px-2 py-0.75 font-sans text-caption whitespace-nowrap text-text-strong",

  /** Red count on the bell (white on red; dark text on the dark-mode red). */
  badge:
    "absolute top-0.5 right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full " +
    "bg-danger-text px-1 text-micro text-on-ink tabular-nums",
} as const;

/* -------------------------------------------------------------------------
 * MENU_SHEET (Ritma, R2) — menu layar penuh di bawah 1024 px
 * Papan "Menu semua halaman (HP)": kisi halaman per kelompok, status
 * koneksi, dan profil. Dialog sungguhan (Radix Dialog).
 * -----------------------------------------------------------------------*/
export const MENU_SHEET = {
  /** Full-screen page-coloured backdrop (Radix Overlay also locks scroll). */
  overlay: "fixed inset-0 bg-bg-page",
  /** Full-screen content. */
  content:
    "fixed inset-0 flex flex-col bg-bg-page text-text-primary outline-none " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 data-[state=open]:ease-out " +
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-120 data-[state=closed]:ease-in",
  /** Centered column on tablets. */
  column: "mx-auto w-full max-w-3xl",

  /** Search field (16 px input, SPEC 4.11 "Di HP, input memakai 16 px"). */
  search:
    "flex min-h-12 items-center gap-2.5 rounded-full border border-border-input bg-bg-field px-3.5 " +
    "text-text-strong focus-within:outline-2 focus-within:outline-focus-ring",
  searchInput:
    "min-w-0 flex-1 border-0 bg-transparent text-text-primary outline-none " +
    "placeholder:text-text-secondary [&::-webkit-search-cancel-button]:hidden",

  /** Section label above each tile grid. */
  sectionLabel: "mt-4.5 mb-1.5 px-1 text-caption text-text-secondary",
  /** Tile grid: 3 columns on phones, more on tablets. */
  grid: "grid grid-cols-3 gap-1 sm:grid-cols-4 md:grid-cols-5",
  /** Page tile. */
  tile:
    "pressable relative flex min-h-23 flex-col items-center gap-2 rounded-3xl " +
    "px-1 pt-3 pb-2.5 text-center text-small text-text-primary",
  tileActive: "bg-bg-panel shadow-e1",
  tileInactive: "hover:bg-bg-muted",
  /** 48 px icon square. */
  tileIcon: "flex size-12 items-center justify-center rounded-2xl",
  tileIconActive: "bg-brand-lime text-on-lime",
  tileIconInactive: "bg-bg-muted text-action-ink",
  /** Count on a tile. */
  tileBadge:
    "absolute top-1.5 right-3.5 flex h-5 min-w-5 items-center justify-center rounded-full " +
    "px-1.5 text-micro tabular-nums",

  /** Empty search result. */
  empty: "px-1 py-8 text-center text-body text-text-secondary",

  /** Footer: connection status and profile row (safe-area padding in MobileMenu.tsx). */
  footer: "flex flex-col gap-2.5 border-t border-border-divider pt-3",
  /** 40 px avatar. */
  avatar:
    "flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-lime " +
    "font-medium text-on-lime",
} as const;

/* -------------------------------------------------------------------------
 * SHELL_MENU (Ritma, R2) — menu akun "…" dan popover bantuan
 * Radix DropdownMenu / Popover. Di mode gelap e.2 menjadi garis, jadi
 * latarnya bg.nested (elevation.ts).
 * -----------------------------------------------------------------------*/
export const SHELL_MENU = {
  /** Plain "…" button in the sidebar profile row. */
  trigger:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full " +
    "text-text-strong hover:bg-bg-muted",
  /** Floating panel. */
  content:
    "min-w-60 rounded-2xl border border-border-panel bg-bg-panel p-1.5 text-text-primary " +
    "shadow-e2 outline-none dark:bg-bg-nested",
  /** Help popover panel. */
  popover:
    "w-72 rounded-2xl border border-border-panel bg-bg-panel p-4 text-text-primary " +
    "shadow-e2 outline-none dark:bg-bg-nested",
  /** Menu row: 44 px touch target. */
  item:
    "flex min-h-11 cursor-default items-center gap-2.5 rounded-xl px-3 text-body text-text-primary " +
    "outline-none select-none data-[highlighted]:bg-bg-muted data-[disabled]:opacity-50",
  /** Small heading above a radio group. */
  label: "px-3 pt-2 pb-1 text-caption text-text-secondary",
  /** Thin line between blocks. */
  separator: "my-1 h-px bg-border-divider",
  /** Check mark at the end of the selected radio row. */
  indicator: "ml-auto flex items-center text-text-primary",
  /** Key cap inside the help popover. */
  kbd: "rounded-lg bg-bg-muted px-2 py-0.75 font-sans text-caption whitespace-nowrap text-text-strong",
} as const;

/* -------------------------------------------------------------------------
 * TABS (3 variants)
 * -----------------------------------------------------------------------*/
export const TABS = {
  /** TabsList per variant. */
  list: {
    pill: "inline-flex items-center gap-1",

    underline:
      "flex items-center gap-6 border-b border-slate-200 dark:border-slate-800",

    segmented:
      "inline-flex items-center gap-1 p-1 rounded-xl " +
      "bg-slate-100 dark:bg-slate-800",
  },

  /** Trigger (tab button) per variant. */
  trigger: {
    pill: {
      base:
        "px-3 py-1.5 rounded-xl text-sm font-bold " +
        "transition-colors " +
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20",
      active: "bg-indigo-600 text-white shadow-sm",
      inactive:
        "text-slate-600 dark:text-slate-400 " +
        "hover:bg-slate-100 dark:hover:bg-slate-800 " +
        "hover:text-slate-900 dark:hover:text-slate-100",
    },

    underline: {
      base:
        "px-1 py-3 text-sm font-bold " +
        "border-b-2 border-transparent transition-colors " +
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20",
      active:
        "border-indigo-500 text-indigo-600 dark:text-indigo-400",
      inactive:
        "text-slate-600 dark:text-slate-400 " +
        "hover:text-slate-900 dark:hover:text-slate-100",
    },

    segmented: {
      base:
        "px-3 py-1.5 rounded-lg text-sm font-bold " +
        "transition-colors " +
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20",
      active:
        "bg-white dark:bg-slate-900 shadow-sm " +
        "text-slate-900 dark:text-slate-100",
      inactive:
        "text-slate-600 dark:text-slate-400 " +
        "hover:text-slate-900 dark:hover:text-slate-100",
    },
  },

  /** Content area (gap from list). */
  content: "mt-4",
} as const;

/* -------------------------------------------------------------------------
 * STEPPER
 * -----------------------------------------------------------------------*/
export const STEPPER = {
  /** Horizontal wrapper. */
  wrapperHorizontal: "flex items-center gap-2",

  /** Vertical wrapper. */
  wrapperVertical: "flex flex-col gap-0",

  /** Single step (horizontal = col, vertical = row). */
  stepHorizontal: "flex flex-col items-center",
  stepVertical: "flex gap-4",

  /** Circle base. */
  circle: {
    base:
      "size-8 rounded-full flex items-center justify-center " +
      "text-sm font-bold transition-all duration-200 shrink-0",
    completed:
      "bg-emerald-500 dark:bg-emerald-400 text-white",
    active:
      "bg-indigo-600 text-white " +
      "ring-4 ring-indigo-100 dark:ring-indigo-900/40",
    upcoming:
      "bg-white dark:bg-slate-900 " +
      "border-2 border-slate-300 dark:border-slate-700 " +
      "text-slate-500 dark:text-slate-400",
  },

  /** Connector (line between steps). */
  connector: {
    base: "flex-1 h-0.5 transition-colors duration-200",
    vertical: "w-0.5 flex-1 min-h-[40px] my-2",
    done: "bg-emerald-500 dark:bg-emerald-400",
    todo: "bg-slate-200 dark:bg-slate-700",
  },

  /** Step label. */
  label: {
    base: "mt-2 text-xs font-bold transition-colors",
    completed: "text-emerald-600 dark:text-emerald-400",
    active: "text-indigo-600 dark:text-indigo-400",
    upcoming: "text-slate-500 dark:text-slate-400",
  },

  /** Size tiers. */
  size: {
    sm: { circle: "size-6 text-xs", label: "text-[10px]" },
    md: { circle: "size-8 text-sm", label: "text-xs" },
    lg: { circle: "size-10 text-base", label: "text-sm" },
  },
} as const;

/* -------------------------------------------------------------------------
 * BREADCRUMB
 * -----------------------------------------------------------------------*/
export const BREADCRUMB = {
  /** Nav wrapper. */
  nav: "flex items-center gap-2",

  /** Segment wrapper (for gap + icon). */
  segment: "flex items-center gap-2",

  /** Home link (app root). */
  home:
    "text-sm font-bold text-slate-900 dark:text-slate-100 " +
    "hover:text-indigo-600 dark:hover:text-indigo-400 " +
    "transition-colors tracking-tight",

  /** Intermediate link. */
  link:
    "text-sm font-medium text-slate-500 dark:text-slate-400 " +
    "hover:text-slate-900 dark:hover:text-slate-100 " +
    "truncate max-w-[150px] transition-colors",

  /** Current (last) segment — non-clickable. */
  current:
    "text-sm font-bold " +
    "text-slate-700 dark:text-slate-200 " +
    "truncate max-w-[150px]",

  /** Separator icon. */
  separator: "size-4 text-slate-300 dark:text-slate-600 shrink-0",
} as const;

/* -------------------------------------------------------------------------
 * PAGE_HEADER
 * -----------------------------------------------------------------------*/
export const PAGE_HEADER = {
  /** Wrapper: flex + separator + spacing. */
  wrapper:
    "flex items-start justify-between gap-4 " +
    "pb-6 mb-6 border-b border-slate-100 dark:border-slate-800",

  /** Left cluster (icon + title block). */
  left: "flex items-start gap-4 min-w-0",

  /** Icon box base (apply semantic variant after). */
  iconBox: "p-2.5 rounded-xl shrink-0",

  /** Icon box semantic variants. */
  iconBoxSemantic: {
    primary: "bg-indigo-50 dark:bg-indigo-900/30",
    success: "bg-emerald-50 dark:bg-emerald-900/30",
    warning: "bg-amber-50 dark:bg-amber-900/30",
    destructive: "bg-rose-50 dark:bg-rose-900/30",
    info: "bg-blue-50 dark:bg-blue-900/30",
    neutral: "bg-slate-100 dark:bg-slate-800",
    ai: "bg-violet-50 dark:bg-violet-900/30",
    inventory: "bg-teal-50 dark:bg-teal-900/30",
  },

  /** Icon color variants (pair with iconBoxSemantic). */
  iconColor: {
    primary: "text-indigo-600 dark:text-indigo-400",
    success: "text-emerald-600 dark:text-emerald-400",
    warning: "text-amber-600 dark:text-amber-400",
    destructive: "text-rose-600 dark:text-rose-400",
    info: "text-blue-600 dark:text-blue-400",
    neutral: "text-slate-600 dark:text-slate-400",
    ai: "text-violet-600 dark:text-violet-400",
    inventory: "text-teal-600 dark:text-teal-400",
  },

  /** Title block wrapper. */
  titleBlock: "space-y-1 min-w-0",

  /** Title text. */
  title:
    "text-xl md:text-2xl font-black tracking-tight " +
    "text-slate-900 dark:text-slate-100 " +
    "truncate",

  /** Subtitle. */
  subtitle:
    "text-sm text-slate-500 dark:text-slate-400 font-medium",

  /** Actions cluster (right-aligned). */
  actions: "flex items-center gap-2 shrink-0",
} as const;

/* -------------------------------------------------------------------------
 * Type exports
 * -----------------------------------------------------------------------*/
export type TabsVariant = keyof typeof TABS.list;
export type StepperState = "completed" | "active" | "upcoming";
export type StepperSize = keyof typeof STEPPER.size;
export type PageHeaderTone = keyof typeof PAGE_HEADER.iconBoxSemantic;

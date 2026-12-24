/**
 * Ritma Navigation Tokens
 * =======================
 * Single source of truth untuk sidebar, bar atas, sidebar geser,
 * tabs, stepper, breadcrumbs, dan page header.
 *
 * Architecture:
 *   - `SIDEBAR.*`      — Ritma sidebar (R2): logo, cabang, menu, status, profil
 *   - `TOPBAR.*`       — Ritma bar atas (R2): pencarian, alat, "Buka kasir"
 *   - `TABS.*`         — List + trigger (3 variants: pill/underline/segmented) + content
 *   - `STEPPER.*`      — Circle + connector + label per state
 *   - `BREADCRUMB.*`   — Nav + home + link + current + separator
 *   - `PAGE_HEADER.*`  — Wrapper + iconBox (7 semantic) + title + subtitle + actions
 *
 * Usage:
 *   import { SIDEBAR, TOPBAR, TABS, STEPPER, BREADCRUMB, PAGE_HEADER }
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
  itemActive: "font-medium",
  /** The shape behind the active item; it slides to the next one. */
  itemPill: "rounded-full bg-bg-panel shadow-e1",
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
 * Tablet dan HP: tombol menu, logo, (pencarian di tablet), Kasir, notifikasi.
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

  /** Search field look for the Ctrl K trigger (tablet and desktop). */
  search:
    "pressable hidden h-11 min-w-0 items-center gap-2.5 rounded-full border bg-bg-field " +
    "pr-2 pl-3.5 text-left text-body text-text-secondary " +
    "md:mx-2 md:flex md:flex-1 md:border-border-input " +
    "lg:mx-0 lg:max-w-95 lg:min-w-55 lg:border-border-control lg:hover:border-border-input",
  /** Red count on the bell (white on red; dark text on the dark-mode red). */
  badge:
    "absolute top-0.5 right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full " +
    "bg-danger-text px-1 text-micro text-on-ink tabular-nums",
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
export type PageHeaderTone = keyof typeof PAGE_HEADER.iconBoxSemantic;

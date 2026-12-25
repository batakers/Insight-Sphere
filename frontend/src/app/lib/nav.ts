/** Styles of the sidebar and the top bar (Ritma, R2). The menu itself is in `nav-menu.ts`. */
import { SAFE_AREA } from "./layout";

/* -------------------------------------------------------------------------
 * SIDEBAR (Ritma, R2) — desktop >= 1024 px
 * 248 px dengan nama menu, atau deretan ikon 76 px kalau diciutkan (25 Des 2026).
 * Putih dengan satu garis kanan border.panel, menu aktif berupa pil putih
 * dengan tile ikon lime. Pusat semua ikon ada di 38 px, di kedua keadaan.
 * -----------------------------------------------------------------------*/
export const SIDEBAR = {
  /**
   * Aside: bg.frame + one right line. Width comes from LAYOUT_CLASS. Absolute in a box
   * of the same width, so its moving edge does not resize the page at every step.
   */
  aside:
    "absolute inset-y-0 left-0 flex flex-col gap-2.5 overflow-hidden " +
    "border-r border-border-panel bg-bg-frame px-4 pt-4 pb-3 " +
    "transition-[width] duration-320 ease-out",

  /** Logo link to Beranda, beside the menu button. */
  logoLink:
    "flex min-h-11 shrink-0 items-center rounded-full px-2 " +
    "transition-opacity duration-200 starting:opacity-0",
  /** Word logo, 30 px tall. */
  logo: "h-7.5 w-auto",

  /** Branch tile: a label for one-branch accounts, a picker for admin and owner. */
  branch:
    "relative flex shrink-0 items-center gap-2.5 rounded-2xl border border-border-control " +
    "overflow-hidden bg-bg-panel py-2 pr-2.5 pl-2 text-text-primary",
  /** Desktop: 44 px tall, with the tile above the menu icons. */
  branchRail: "py-0.75 pl-0.75 transition-colors duration-200",
  /** Picker: the real select lies over the tile, invisible, so the phone opens its own list. */
  branchPicker:
    "hover:bg-bg-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 " +
    "has-[:focus-visible]:outline-focus-ring",
  branchSelect:
    "absolute inset-0 size-full min-h-11 cursor-pointer appearance-none bg-bg-panel text-text-primary opacity-0",
  /** 36 px lime tile with the store icon. */
  branchTile:
    "flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-lime text-on-lime",

  /** Scrollable menu (thin scrollbar on short screens). Small inset so the active pill's ring is not clipped. */
  nav:
    "-mx-1 -my-0.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain px-1 py-0.5 [scrollbar-width:thin]",

  /** Icons only: no scrollbar, it would cover them. */
  navCollapsed: "[scrollbar-width:none]",

  /** Small group label (expanded). As tall as `groupDivider`, so the icons stay in place. */
  groupLabel:
    "flex h-8.5 items-end px-2.5 pb-1 text-caption whitespace-nowrap text-text-secondary " +
    "transition-opacity duration-200 starting:opacity-0 pointer-fine:h-6 pointer-fine:pb-0.5",
  /** Solid line between groups when collapsed (labels are hidden), halfway its own height. */
  groupDivider: "mx-2 h-8.5 translate-y-1/2 border-t border-border-panel pointer-fine:h-6",

  /** Menu item: 44 px pill for a finger, 34 px for a mouse. */
  item:
    "pressable relative flex min-h-11 items-center gap-2.5 overflow-hidden rounded-full " +
    "py-0 pr-2.5 pl-2 text-body text-text-primary pointer-fine:min-h-8.5",
  /** Text beside an icon. It fades; the wider sidebar uncovers it. */
  label: "min-w-0 flex-1 overflow-hidden whitespace-nowrap transition-opacity duration-200",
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
  footer: "flex shrink-0 flex-col gap-1.5",

  /** Profile row. */
  profile: "flex items-center gap-2.5 pr-0.5 pl-1",
  /** 36 px lime avatar with the initial. */
  avatar:
    "flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-lime " +
    "text-body font-medium text-on-lime",
  /** Name + "role · lihat profil" link. */
  profileLink: "flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg leading-tight",
  profileName: "block truncate text-body font-medium text-text-primary",
  profileMeta: "block truncate text-caption text-text-secondary",
} as const;

/* -------------------------------------------------------------------------
 * GROUP_BAR — menu di bawah 1024 px (25 Des 2026)
 * Paling banyak lima kelompok. HP: kapsul melayang di bawah layar. Tablet:
 * deretan ikon 88 px di sisi kiri, dengan nama di bawah ikonnya. "Lainnya"
 * membuka kartu, dan halaman sekelompok jadi deretan tab di atas isi halaman
 * (GroupPages). Ruang di bawah halaman di HP: SAFE_AREA.phoneBar.
 * -----------------------------------------------------------------------*/
export const GROUP_BAR = {
  /** The dimmed page while the card is open. */
  scrim: "fixed inset-0 bg-on-lime/40 transition-opacity duration-320 ease-out",
  /** 12 px from the edges, or the notch and home indicator. Gone while the keyboard leaves little room. */
  root:
    "absolute bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] " +
    "left-[max(0.75rem,env(safe-area-inset-left,0px))] right-[max(0.75rem,env(safe-area-inset-right,0px))] " +
    "[@media(orientation:portrait)_and_(max-height:30rem)]:hidden " +
    // Tablets: a column beside the page, clear of the notch.
    "md:relative md:inset-auto md:h-full md:w-[calc(5.5rem+env(safe-area-inset-left,0px))] md:shrink-0 " +
    "md:border-r md:border-border-panel md:bg-bg-frame md:pr-2 md:pl-[calc(0.5rem+env(safe-area-inset-left,0px))] " +
    "md:pt-[max(0.75rem,env(safe-area-inset-top,0px))] md:pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] " +
    "lg:hidden",
  /** Above the card, whose shadow would fall on it. */
  bar:
    "relative z-10 grid auto-cols-fr grid-flow-col rounded-full border border-border-panel bg-bg-frame p-1 shadow-e2 " +
    "md:flex md:h-full md:flex-col md:gap-1 md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none",
  /** The lime shape behind the shown tab; it slides to the next one. */
  pill: "rounded-full bg-brand-lime",
  /** One group: 56 px tall, icon above its name. */
  tab:
    "relative h-14 min-w-0 flex-col gap-0.5 px-1 text-caption text-text-primary " +
    "transition-colors duration-200",
  tabShown: "text-on-lime not-disabled:hover:text-on-lime",
  /** "Lainnya" on tablets: at the bottom, beside its card. */
  more: "md:mt-auto",
  /** Count on the icon, right of its middle. */
  badge: "top-1 right-auto left-1/2 ml-1.5",

  /** The card of "Lainnya": above the bar on phones, beside it on tablets. */
  card:
    "absolute inset-x-0 bottom-full mb-2.5 max-h-[calc(100dvh-8rem)] overflow-x-hidden overflow-y-auto " +
    "overscroll-contain rounded-4xl border border-border-panel bg-bg-frame p-2 shadow-e3 " +
    "origin-bottom-right transition-[translate,scale,opacity,visibility] duration-320 ease-out " +
    "md:inset-x-auto md:bottom-3 md:left-full md:mb-0 md:ml-2.5 md:w-84 md:max-h-[calc(100dvh-1.5rem)] md:origin-bottom-left",
  cardClosed: "invisible translate-y-2.5 scale-80 opacity-0",
  /** One page: 48 px. */
  page: "min-h-12 pointer-fine:min-h-12",
  account: "mb-2 flex items-center gap-2.5 border-b border-border-divider px-2 pb-2",
  tools: "mt-2 flex items-center gap-2 border-t border-border-divider pt-2",

  /** Pages of the open group, above the page. Runs to the screen edges, so a cut-off name shows there is more. */
  tabs: "no-scrollbar -mx-4 mb-3 overflow-x-auto px-4 md:-mx-6 md:px-6 lg:hidden",
  tabLink:
    "pressable relative flex min-h-11 shrink-0 scroll-mt-4 items-center rounded-full px-3 text-body whitespace-nowrap text-text-strong " +
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring",
} as const;

/* -------------------------------------------------------------------------
 * TOPBAR (Ritma, R2) — bar atas
 * Desktop: pencarian Ctrl K, mode gelap, bantuan, notifikasi, "Buka kasir".
 * Tablet: simbol, cabang, pencarian, Kasir, notifikasi.
 * HP: simbol, cabang, Kasir, notifikasi.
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
  logoLink: "flex min-h-11 shrink-0 items-center rounded-full lg:hidden",
  /** Branch on phones and tablets, beside the symbol. */
  branch: "mr-auto h-11 min-w-0 max-w-60 flex-1 md:max-w-44 rounded-full py-0 pr-3 pl-3.5",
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

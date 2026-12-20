/**
 * InsightSphere Layout Constants
 * ==================================
 * Single source of truth untuk layout dimensions: header height,
 * sidebar width, content max-widths, page template tokens.
 *
 * Architecture:
 *   - `LAYOUT_PX.*`      — Numeric pixel values (for JS, inline style)
 *   - `LAYOUT_CLASS.*`   — Tailwind class strings
 *   - `LAYOUT_TEMPLATE.*` — Pre-built page template class combos
 *
 * Usage:
 *   import { LAYOUT_CLASS, LAYOUT_TEMPLATE } from "@/app/lib/layout";
 *
 *   // Header with fixed height
 *   <header className={LAYOUT_CLASS.headerHeight}>...</header>
 *
 *   // Sidebar expanded/collapsed
 *   <aside className={LAYOUT_CLASS.sidebarExpanded}>...</aside>
 *
 *   // Page template (main content area with max-width + padding)
 *   <main className={LAYOUT_TEMPLATE.pageWrapper}>...</main>
 *
 * Design principles:
 *   1. Ritma shell (R2): the desktop top bar is at least **76px** (SIZE.topbar);
 *      below 1024px the top bar is 64–68px plus the safe-area inset.
 *   2. Sidebar expanded = **248px**, collapsed = **76px** (icon only).
 *   3. Content max-width = **1440px (max-w-7xl)** at dashboard level.
 *   4. Legacy `headerHeight` (56px) is kept for pages that still offset by it.
 */

/* -------------------------------------------------------------------------
 * NUMERIC VALUES (for JS, calculations, inline style)
 * -----------------------------------------------------------------------*/

export const LAYOUT_PX = {
  /** App header height (sticky top). */
  headerHeight: 56,

  /** Sidebar widths (Ritma, R2). */
  sidebarExpanded: 248,
  sidebarCollapsed: 76,

  /** Drawer widths (right-side detail). */
  drawerSm: 384,     // max-w-sm
  drawerMd: 448,     // max-w-md
  drawerLg: 672,     // max-w-2xl
  drawerXl: 896,     // max-w-4xl

  /** Bottom sheet heights (mobile). */
  bottomSheetSm: "50vh",
  bottomSheetMd: "70vh",
  bottomSheetLg: "85vh",

  /** Content max-widths. */
  contentAuth: 384,       // max-w-sm
  contentForm: 672,       // max-w-2xl
  contentArticle: 896,    // max-w-3xl
  contentDashboard: 1440, // max-w-7xl

  /** Modal max-widths. */
  modalSm: 448,   // max-w-md
  modalMd: 512,   // max-w-lg
  modalLg: 672,   // max-w-2xl
  modalXl: 896,   // max-w-4xl

  /** Print sizes (thermal receipt). */
  receipt80mm: "80mm",
  receipt58mm: "58mm",
} as const;

/* -------------------------------------------------------------------------
 * CLASS STRINGS
 * -----------------------------------------------------------------------*/

export const LAYOUT_CLASS = {
  /* ---------- Header ---------- */
  /** App header: 56px fixed height. */
  headerHeight: "h-14",
  /** Header sticky positioning. */
  headerSticky:
    "sticky top-0 h-14 bg-bg-page border-b border-border-panel",

  /* ---------- Sidebar ---------- */
  /** Sidebar expanded (248px, SIZE.sidebar). */
  sidebarExpanded: "w-62",
  /** Sidebar collapsed (76px — icon only). */
  sidebarCollapsed: "w-19",
  /** Sidebar container (Ritma: bg.frame with one right line). */
  sidebarContainer:
    "h-full bg-bg-frame border-r border-border-panel " +
    "flex flex-col shrink-0 " +
    "transition-[width] duration-200 ease-out",

  /* ---------- Content wrappers ---------- */
  /** Auth pages (narrow). */
  contentAuth: "w-full max-w-sm mx-auto",
  /** Form pages. */
  contentForm: "w-full max-w-2xl mx-auto",
  /** Article / docs. */
  contentArticle: "w-full max-w-3xl mx-auto",
  /** Dashboard (default). */
  contentDashboard: "w-full max-w-7xl mx-auto",
  /** Full bleed (workspace, POS). */
  contentBleed: "w-full",

  /* ---------- Responsive padding ---------- */
  /** Responsive page padding (X + Y). */
  pagePadding: "px-4 md:px-6 lg:px-8 py-4 md:py-6 lg:py-8",
  /** X-only padding. */
  pagePaddingX: "px-4 md:px-6 lg:px-8",
  /** Y-only padding. */
  pagePaddingY: "py-4 md:py-6 lg:py-8",

  /* ---------- Main layout ---------- */
  /** Main content area (scroll, flex-1 in shell). */
  mainScroll: "flex-1 overflow-y-auto",
  /** Main with header offset (accounts for sticky header). */
  mainWithHeader: "flex-1 overflow-y-auto min-h-[calc(100vh-56px)]",

  /* ---------- App shell (dual-column) ---------- */
  /** App shell root container (sidebar + main). */
  appShell: "flex h-screen overflow-hidden",

  /* ---------- Full height ---------- */
  /** Full viewport height (dynamic, follows the phone browser bars). */
  fullViewport: "h-dvh",
  /** Full viewport minus header. */
  viewportMinusHeader: "h-[calc(100vh-56px)]",
} as const;

/* -------------------------------------------------------------------------
 * SAFE AREAS (R2)
 *
 * `viewport-fit=cover` lets the page run under the notch and the rounded
 * corners. Horizontal padding is the usual padding or the notch inset,
 * whichever is larger (landscape phones). Values without a notch are the
 * normal 12/16/20/24/32 px.
 * -----------------------------------------------------------------------*/

const SAFE_X = "pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))]";
const SAFE_X_MD =
  "md:pl-[max(1.5rem,env(safe-area-inset-left,0px))] md:pr-[max(1.5rem,env(safe-area-inset-right,0px))]";
const SAFE_X_LG =
  "lg:pl-[max(2rem,env(safe-area-inset-left,0px))] lg:pr-[max(2rem,env(safe-area-inset-right,0px))]";

export const SAFE_AREA = {
  /** 16 px sides, or the notch inset. */
  x: SAFE_X,
  /** 12 px sides, or the notch inset (phone menu tile grid). */
  x3: "pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))]",
  /** 24 px sides from 768 px. */
  xMd: SAFE_X_MD,
  /** 20 px sides from 768 px (phone menu tile grid). */
  x5Md: "md:pl-[max(1.25rem,env(safe-area-inset-left,0px))] md:pr-[max(1.25rem,env(safe-area-inset-right,0px))]",
  /** Page and top bar sides: 16 / 24 / 32 px. */
  page: `${SAFE_X} ${SAFE_X_MD} ${SAFE_X_LG}`,
  /** Fullscreen shell (Kasir): all four insets around the page. */
  all:
    "pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] " +
    "pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]",
} as const;

/* -------------------------------------------------------------------------
 * PAGE TEMPLATES (pre-built compositions)
 * -----------------------------------------------------------------------*/

export const LAYOUT_TEMPLATE = {
  /** Dashboard page wrapper (max-w-7xl + responsive padding). */
  pageWrapper:
    "w-full max-w-7xl mx-auto " +
    "px-4 md:px-6 lg:px-8 py-4 md:py-6 lg:py-8",

  /** Auth page wrapper (centered, narrow). */
  authPage:
    "min-h-screen flex items-center justify-center " +
    "bg-slate-50 dark:bg-slate-950 px-6",

  /** Error page wrapper (centered, no chrome). */
  errorPage:
    "min-h-screen flex items-center justify-center " +
    "bg-slate-50 dark:bg-slate-950 px-6 text-center",

  /** Form page wrapper (narrower than dashboard). */
  formPage:
    "w-full max-w-2xl mx-auto " +
    "px-4 md:px-6 py-4 md:py-6 lg:py-8",

  /** Full bleed workspace (POS, kanban). */
  workspacePage:
    "w-full h-[calc(100vh-56px)] overflow-hidden",

  /** Page stack default (vertical gap between sections). */
  pageStack: "space-y-6",

  /** Section stack (between h2 sections). */
  sectionStack: "space-y-8",
} as const;

/* -------------------------------------------------------------------------
 * DECORATIVE LAYOUT TOKENS
 * -----------------------------------------------------------------------*/

export const LAYOUT_DECORATION = {
  portalOrnament: {
    primary:
      "absolute top-0 right-0 w-[500px] h-[500px] " +
      "bg-indigo-50 rounded-full blur-[120px] opacity-50 -mr-48 -mt-48",
    secondary:
      "absolute bottom-0 left-0 w-[400px] h-[400px] " +
      "bg-slate-100 rounded-full blur-[100px] opacity-60 -ml-32 -mb-32",
  },
} as const;

/* -------------------------------------------------------------------------
 * Type exports
 * -----------------------------------------------------------------------*/
export type LayoutClass = keyof typeof LAYOUT_CLASS;
export type LayoutTemplate = keyof typeof LAYOUT_TEMPLATE;

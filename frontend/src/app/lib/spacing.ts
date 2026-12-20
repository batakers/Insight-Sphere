/**
 * Ritma Spacing & Sizing Tokens
 * =============================
 * Single source of truth for padding, margin, gap, icon sizes, and sizes.
 * Values come from the approved "Token desain" board (SPEC 4.11, 20 Des 2026).
 *
 * Architecture:
 *   - `S.*`         — Ritma spacing scale (11 steps) in Tailwind units (4px each)
 *   - `GAP.*`       — Semantic gap (tight/default/loose/generous)
 *   - `STACK.*`     — Vertical stack spacing (space-y)
 *   - `ROW.*`       — Horizontal row spacing (space-x or gap)
 *   - `ICON.*`      — Icon size tokens (size-2 → size-16)
 *   - `ICON_BY_CONTEXT.*` — Per-context icon size (in button, badge, etc)
 *   - `PAD.*`       — Padding presets per component type
 *   - `SIZE.*`      — Ritma sizes: controls, icons, tiles, sidebar, top bar
 *
 * Usage:
 *   import { GAP, STACK, ICON, PAD, SIZE } from "@/app/lib/spacing";
 *   import { cn } from "@/app/lib/utils";
 *
 *   // Semantic gap
 *   <div className={cn("flex items-center", GAP.default)}>...</div>
 *
 *   // Stack
 *   <div className={STACK.default}>
 *     <Card />
 *     <Card />
 *   </div>
 *
 *   // Icon
 *   <Check className={ICON.md} />
 *
 *   // Padding and control height
 *   <div className={PAD.card}>...</div>
 *   <button className={cn(SIZE.controlMd, "px-4")}>Simpan</button>
 *
 * Design principles:
 *   1. Multiples of 4, plus 2 and 6 for small gaps inside components.
 *      Scale: 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48 px. No arbitrary values.
 *   2. Controls are 8 apart, cards 12–16, card content 20, page edge 32
 *      (16 on phones).
 *   3. Touch targets are at least 44 px (`SIZE.controlMd`).
 *   4. Semantic names preferred (tight/default/loose) over numeric (gap-2).
 *   5. Icon size matches text size context (xs=size-3, sm=size-3.5, md=size-4).
 *      Ritma icons are 16 px in text (`ICON.md`) and 18 px in buttons and
 *      menus (`SIZE.iconMd`).
 */

/* -------------------------------------------------------------------------
 * BASE SCALE (numeric classes)
 * -----------------------------------------------------------------------*/

/** Ritma spacing scale (Tailwind spacing, 4px base) — the 11 board steps. */
export const S = {
  /** 0px — reset. */
  0: "0",
  /** 2px — s.0.5, inside components. */
  0.5: "0.5",
  /** 4px — s.1 */
  1: "1",
  /** 6px — s.1.5, inside components. */
  1.5: "1.5",
  /** 8px — s.2, between controls. */
  2: "2",
  /** 12px — s.3, between cards. */
  3: "3",
  /** 16px — s.4, between cards, page edge on phones. */
  4: "4",
  /** 20px — s.5, card content. */
  5: "5",
  /** 24px — s.6 */
  6: "6",
  /** 32px — s.8, page edge. */
  8: "8",
  /** 40px — s.10 */
  10: "10",
  /** 48px — s.12 */
  12: "12",
} as const;

/* -------------------------------------------------------------------------
 * SEMANTIC GAP (flex/grid gap-*)
 * -----------------------------------------------------------------------*/

/**
 * Gap tokens (flex/grid spacing between children).
 * Use these preferred semantic names over `gap-2`, `gap-3`, etc.
 */
export const GAP = {
  /** No gap. */
  none: "gap-0",

  /** 2px — Icon + tight label pair (rare). */
  tight: "gap-0.5",

  /** 4px — Badge internal, compact row. */
  compact: "gap-1",

  /** 6px — Form label + helper. */
  snug: "gap-1.5",

  /** 8px — **Default** button groups, toolbar, card content. */
  default: "gap-2",

  /** 12px — Spacious row, card header + body. */
  loose: "gap-3",

  /** 16px — Grid between cards, form field groups. */
  generous: "gap-4",

  /** 24px — Section between dashboard rows. */
  spacious: "gap-6",

  /** 32px — Between major page sections. */
  section: "gap-8",
} as const;

export type GapTier = keyof typeof GAP;

/* -------------------------------------------------------------------------
 * VERTICAL STACK (space-y-*)
 * -----------------------------------------------------------------------*/
export const STACK = {
  /** No gap between stacked items. */
  none: "space-y-0",

  /** 4px — Tight list. */
  tight: "space-y-1",

  /** 8px — Form field internal (label+helper). */
  compact: "space-y-2",

  /** 12px — Nav links, menu items. */
  snug: "space-y-3",

  /** 16px — **Default** form stack, card content stack. */
  default: "space-y-4",

  /** 24px — Page section stack. */
  loose: "space-y-6",

  /** 32px — Between major sections. */
  generous: "space-y-8",

  /** 48px — Hero / landing page sections. */
  section: "space-y-12",
} as const;

/* -------------------------------------------------------------------------
 * HORIZONTAL ROW (space-x-* — rare, prefer flex+gap)
 * -----------------------------------------------------------------------*/
export const ROW = {
  none: "space-x-0",
  tight: "space-x-1",
  compact: "space-x-2",
  default: "space-x-3",
  loose: "space-x-4",
  generous: "space-x-6",
} as const;

/* -------------------------------------------------------------------------
 * ICON SIZES (for Lucide icons, inline SVGs)
 *
 * | Token | Class   | Pixels | Typical pairing                      |
 * |-------|---------|--------|--------------------------------------|
 * | 2xs   | size-2  | 8px    | status dot (rare inline)             |
 * | xs    | size-3  | 12px   | xs button, badge internal, chart dot |
 * | sm    | size-3.5| 14px   | sm button                            |
 * | md    | size-4  | 16px   | **Default** — md button, body icon   |
 * | lg    | size-5  | 20px   | lg button, card header               |
 * | xl    | size-6  | 24px   | Hero icon, alert banner              |
 * | 2xl   | size-8  | 32px   | Empty state icon                     |
 * | 3xl   | size-10 | 40px   | Large feature icon                   |
 * -----------------------------------------------------------------------*/
export const ICON = {
  /** 8px — status dot inline. */
  "2xs": "size-2",
  /** 12px — xs button, badge, chart dot. */
  xs: "size-3",
  /** 14px — sm button. */
  sm: "size-3.5",
  /** 16px — **Default** md button, body icon. */
  md: "size-4",
  /** 20px — lg button, card header icon. */
  lg: "size-5",
  /** 24px — Hero icon, alert banner. */
  xl: "size-6",
  /** 32px — Empty state icon. */
  "2xl": "size-8",
  /** 40px — Large feature icon. */
  "3xl": "size-10",
  /** 64px — Marketing / onboarding hero. */
  "4xl": "size-16",
} as const;

export type IconSize = keyof typeof ICON;

/* -------------------------------------------------------------------------
 * ICON SIZE BY CONTEXT
 * -----------------------------------------------------------------------*/
export const ICON_BY_CONTEXT = {
  /* ---------- Buttons (match BTN.size tier) ---------- */
  buttonXs: ICON.xs,      // 12px
  buttonSm: ICON.sm,      // 14px
  buttonMd: ICON.md,      // 16px
  buttonLg: ICON.md,      // 16px
  buttonXl: ICON.lg,      // 20px

  /* ---------- Form ---------- */
  input: ICON.md,         // inside input (search, calendar)
  checkbox: ICON.xs,      // check mark inside checkbox
  switch: ICON.xs,        // icon inside switch thumb

  /* ---------- Display ---------- */
  badge: ICON.xs,         // 12px inside badge
  chip: ICON.xs,
  kpiDecor: ICON.lg,      // 20px top-right KPI icon box
  cardHeader: ICON.lg,    // 20px card header accent

  /* ---------- Alerts ---------- */
  alertSm: ICON.md,       // 16px inline alert
  alertMd: ICON.lg,       // 20px default alert
  alertLg: ICON.xl,       // 24px large alert

  /* ---------- Empty ---------- */
  emptyState: ICON["2xl"], // 32px empty state icon

  /* ---------- Navigation ---------- */
  sidebarNav: ICON.lg,    // 20px sidebar nav icon
  breadcrumb: ICON.md,    // 16px separator
  tabs: ICON.md,

  /* ---------- Data ---------- */
  tableRow: ICON.md,      // 16px inline row action
  sortIndicator: ICON.xs, // 12px arrow on sortable column

  /* ---------- Status ---------- */
  statusDot: ICON["2xs"], // 8px

  /* ---------- Hero / Marketing ---------- */
  hero: ICON["3xl"],      // 40px
  heroLarge: ICON["4xl"], // 64px
} as const;

/* -------------------------------------------------------------------------
 * PADDING PRESETS (per-component)
 * -----------------------------------------------------------------------*/
export const PAD = {
  /* ---------- Cards ---------- */
  /** 16px — Compact card, list item. */
  cardCompact: "p-4",
  /** 20px — **Default** card content (s.5). */
  card: "p-5",
  /** 32px — Spacious card, hero. */
  cardLarge: "p-8",

  /* ---------- Modals ---------- */
  /** Modal body default. */
  modalBody: "p-6",
  /** Modal header. */
  modalHeader: "px-6 py-4",
  /** Modal footer. */
  modalFooter: "px-6 py-4",

  /* ---------- Buttons (from BTN.size) ---------- */
  buttonXs: "px-3 py-1",
  buttonSm: "px-3 py-1.5",
  /** At least 44px tall (control.md, touch target). */
  buttonMd: "min-h-11 px-4 py-2",
  /** At least 52px tall (control.lg): sign-in, Bayar. */
  buttonLg: "min-h-13 px-5 py-3",
  buttonXl: "min-h-13 px-6 py-3",

  /* ---------- Inputs ---------- */
  inputSm: "px-3 py-2",
  /** At least 44px tall (control.md). */
  inputMd: "min-h-11 px-4 py-2",
  /** At least 52px tall (control.lg): sign-in screen. */
  inputLg: "min-h-13 px-4 py-3",

  /* ---------- Page containers ---------- */
  /** Page edge: 16px on phones, 32px from md up. */
  page: "p-4 md:p-8",
  /** Section padding. */
  section: "py-6 md:py-8 lg:py-12",

  /* ---------- Table cells ---------- */
  /** Default table cell. */
  tableCell: "px-4 py-3",
  /** Compact table cell. */
  tableCellCompact: "px-3 py-2",
  /** Table head cell. */
  tableHead: "px-4 py-3",
} as const;

/* -------------------------------------------------------------------------
 * RITMA SIZES ("Ukuran" on the board)
 *
 * | Token          | px           | Used for                               |
 * |----------------|--------------|----------------------------------------|
 * | control.md     | 44           | Buttons, inputs, tabs · min touch target|
 * | control.lg     | 52           | Sign-in screen, Bayar button           |
 * | icon.sm/md     | 16 / 18      | Icon in text / in buttons and menus    |
 * | tile           | 28 · 32 · 40 | Menu icon · KPI card · product         |
 * | sidebar        | 248          | Sidebar width                          |
 * | topbar         | 76           | Top bar height                         |
 * | drawer         | 340 (320)    | Right panel width (320 in Inventaris)  |
 * | content.max    | 1440         | Max page width                         |
 * -----------------------------------------------------------------------*/
export const SIZE = {
  /** 44px — buttons, inputs, tabs; minimum touch target. */
  controlMd: "min-h-11",
  /** 52px — sign-in screen, Bayar button. */
  controlLg: "min-h-13",
  /** 16px — icon inside text. */
  iconSm: "size-4",
  /** 18px — icon in buttons and menus. */
  iconMd: "size-4.5",
  /** 28px — menu icon tile. */
  tileSm: "size-7",
  /** 32px — KPI card icon tile. */
  tileMd: "size-8",
  /** 40px — product tile. */
  tileLg: "size-10",
  /** 248px — sidebar width. */
  sidebar: "w-62",
  /** 76px — top bar height. */
  topbar: "h-19",
  /** 340px — right panel width. */
  drawer: "w-85",
  /** 320px — right panel width in Inventaris. */
  drawerInventory: "w-80",
  /** 1440px — max page width. */
  contentMax: "max-w-360",

  /** Numeric values (px) for inline styles and calculations. */
  px: {
    controlMd: 44,
    controlLg: 52,
    iconSm: 16,
    iconMd: 18,
    tileSm: 28,
    tileMd: 32,
    tileLg: 40,
    sidebar: 248,
    topbar: 76,
    drawer: 340,
    drawerInventory: 320,
    contentMax: 1440,
  },
} as const;

/* -------------------------------------------------------------------------
 * HELPER: Determine icon size from button size
 * -----------------------------------------------------------------------*/
export function iconSizeForButton(
  buttonSize: "xs" | "sm" | "md" | "lg" | "xl",
): IconSize {
  const map = {
    xs: "xs",
    sm: "sm",
    md: "md",
    lg: "md",
    xl: "lg",
  } as const;
  return map[buttonSize];
}

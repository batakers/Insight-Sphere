/**
 * Ritma Border Radius Tokens
 * ==========================
 * Single source of truth for border radius policy.
 * Values come from the approved "Token desain" board (SPEC 4.11, 20 Des 2026).
 *
 * Architecture:
 *   - `R.*`        — 7 Ritma radius tiers + none (class strings)
 *   - `R_PX.*`     — Numeric pixel values (for inline style / calculations)
 *   - `R_COMPONENT.*` — Pre-mapped per-component radius
 *   - `R_DIRECTIONAL.*` — Per-corner radius (top-only, bottom-only)
 *   - `BANNED_RADII` — Legacy values to refuse in code review
 *
 * Usage:
 *   import { R, R_COMPONENT } from "@/app/lib/radii";
 *   import { cn } from "@/app/lib/utils";
 *
 *   // By component type (recommended — self-documenting)
 *   <button className={cn(R_COMPONENT.button, "...")}>Simpan</button>
 *   <div className={R_COMPONENT.card}>...</div>
 *
 *   // By tier
 *   <div className={cn(R.md, "p-4")}>...</div>       // 12px
 *
 * Design principles:
 *   1. 7 tiers: 4, 8, 12, 16, 24, 28 px and full. Closed system.
 *      Old values 14, 18, 20, and 22 px merge into 12, 16, or 24.
 *   2. Buttons, menus, chips, and tags are pills; icon buttons are round.
 *      Cards, tables, and the right panel are 24 px; inputs are 12 px.
 *   3. `rounded-md` stays BANNED (lint) — it used to be an off-scale 6/10px.
 *   4. Nested radius rule: child ≤ parent (a box inside a 24 px card is 16 px).
 *   5. Tailwind names are mapped in `src/styles/theme.css`. Note that
 *      `rounded-lg` and `rounded-xl` are both 12 px there, because older
 *      components use `rounded-lg` as 12 px; tokens use `rounded-xl`.
 *        --radius-input: 0.75rem  (12px → R.md)
 *        --radius-card:  1.5rem   (24px → R.xl)
 */

/* -------------------------------------------------------------------------
 * RADIUS TIERS (class strings)
 * -----------------------------------------------------------------------*/

/**
 * | Tier | Ritma  | Class        | Pixels | Use case                              |
 * |------|--------|--------------|--------|---------------------------------------|
 * | xs   | r.xs   | rounded-xs   | 4px    | Chart bars, small marks               |
 * | sm   | r.sm   | rounded-sm   | 8px    | Small photos, small tiles             |
 * | md   | r.md   | rounded-xl   | 12px   | Inputs, icon tiles, selected rows     |
 * | lg   | r.lg   | rounded-2xl  | 16px   | Boxes inside a card                   |
 * | xl   | r.xl   | rounded-3xl  | 24px   | Cards, right panel, tables            |
 * | 2xl  | r.2xl  | rounded-4xl  | 28px   | Brand panel on the sign-in screen     |
 * | full | r.full | rounded-full | ∞      | Buttons, pills, tags, avatars         |
 */
export const R = {
  /** 4px — Chart bars, small marks. */
  xs: "rounded-xs",

  /** 8px — Small photos, small tiles. */
  sm: "rounded-sm",

  /** 12px — Inputs, icon tiles, selected rows. Aligns with `--radius-input`. */
  md: "rounded-xl",

  /** 16px — Boxes inside a card. */
  lg: "rounded-2xl",

  /** 24px — Cards, right panel, tables, modals. Aligns with `--radius-card`. */
  xl: "rounded-3xl",

  /** 28px — Brand panel on the sign-in screen. */
  "2xl": "rounded-4xl",

  /** ∞ — Buttons, pills, tags, avatars, round icon buttons. */
  full: "rounded-full",

  /** 0 — Reset (almost never used; prefer tier). */
  none: "rounded-none",
} as const;

export type RadiusTier = keyof typeof R;

/* -------------------------------------------------------------------------
 * NUMERIC PIXEL VALUES (for inline styles, JS calculations)
 * -----------------------------------------------------------------------*/
export const R_PX = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 28,
  full: 999,
  none: 0,
} as const;

/* -------------------------------------------------------------------------
 * PER-COMPONENT RADIUS (self-documenting mappings)
 * Prefer this over raw `R.*` for readability.
 * -----------------------------------------------------------------------*/
export const R_COMPONENT = {
  /* ---------- Interactive ---------- */
  /** Button (all sizes) — pill. */
  button: R.full,
  /** Icon button — round. */
  iconButton: R.full,
  /** Link (rarely rounded). */
  link: R.none,
  /** Circular icon button. */
  iconButtonCircle: R.full,

  /* ---------- Form ---------- */
  /** Input, select, textarea. */
  input: R.md,
  /** Checkbox (small squares). */
  checkbox: R.xs,
  /** Radio (circle). */
  radio: R.full,
  /** Switch track. */
  switchTrack: R.full,
  /** Switch thumb. */
  switchThumb: R.full,
  /** Search bar (top bar) — pill. */
  searchBar: R.full,

  /* ---------- Container ---------- */
  /** Card (default). */
  card: R.xl,
  /** Card hero (featured, e.g. the lime highlight card). */
  cardHero: R.xl,
  /** Box inside a card. */
  nested: R.lg,
  /** Right panel (drawer). */
  drawer: R.xl,
  /** Modal / Dialog. */
  modal: R.xl,
  /** Popover. */
  popover: R.lg,
  /** Tooltip. */
  tooltip: R.sm,
  /** Dropdown menu content. */
  dropdown: R.lg,
  /** Dropdown menu item. */
  dropdownItem: R.md,
  /** Alert banner. */
  alert: R.lg,
  /** Toast notification. */
  toast: R.lg,
  /** Empty state. */
  empty: R.xl,
  /** Brand panel on the sign-in screen. */
  brandPanel: R["2xl"],

  /* ---------- Data Display ---------- */
  /** Chip / tag — pill. */
  chip: R.full,
  /** Badge pill. */
  badge: R.full,
  /** Status dot. */
  statusDot: R.full,
  /** Avatar (user). */
  avatar: R.full,
  /** Avatar (role/brand, square-ish). */
  avatarSquare: R.md,
  /** Table wrapper. */
  table: R.xl,
  /** Selected table row. */
  selectedRow: R.md,
  /** KPI card. */
  kpi: R.xl,
  /** Icon tile inside a card. */
  iconBox: R.md,
  /** Small photo / small tile. */
  photo: R.sm,
  /** Chart bar. */
  chartBar: R.xs,

  /* ---------- Misc ---------- */
  /** Progress bar. */
  progress: R.full,
  /** Skeleton. */
  skeleton: R.sm,
  /** Kbd key chip. */
  kbd: R.xs,
  /** Code block inline. */
  code: R.xs,
} as const;

/* -------------------------------------------------------------------------
 * DIRECTIONAL RADIUS (per-corner)
 * For elements anchored to viewport edges (drawers, sticky bars).
 * Sm = 8px, Md = 12px, Lg = 16px, Xl = 24px.
 * -----------------------------------------------------------------------*/
export const R_DIRECTIONAL = {
  /* ---------- Top corners only ---------- */
  /** Bottom sheet, sticky top. */
  topSm: "rounded-t-sm",
  topMd: "rounded-t-xl",
  topLg: "rounded-t-2xl",
  /** Bottom drawer (mobile sheet) — pair with DRAWER.bottom. */
  topXl: "rounded-t-3xl",

  /* ---------- Bottom corners only ---------- */
  bottomSm: "rounded-b-sm",
  bottomMd: "rounded-b-xl",
  bottomLg: "rounded-b-2xl",
  bottomXl: "rounded-b-3xl",

  /* ---------- Left corners only ---------- */
  leftSm: "rounded-l-sm",
  leftMd: "rounded-l-xl",
  leftLg: "rounded-l-2xl",
  leftXl: "rounded-l-3xl",

  /* ---------- Right corners only ---------- */
  rightSm: "rounded-r-sm",
  rightMd: "rounded-r-xl",
  rightLg: "rounded-r-2xl",
  rightXl: "rounded-r-3xl",
} as const;

/* -------------------------------------------------------------------------
 * BANNED PATTERNS (for lint / code review)
 * -----------------------------------------------------------------------*/
export const BANNED_RADII = [
  "rounded-md",        // banned by lint; use R.md (12px)
  "rounded-[6px]",     // off-scale
  "rounded-[10px]",    // off-scale
  "rounded-[14px]",    // old value, merged into 12px (R.md)
  "rounded-[18px]",    // old value, merged into 16px (R.lg)
  "rounded-[20px]",    // old value, merged into 24px (R.xl)
  "rounded-[22px]",    // old value, merged into 24px (R.xl)
  "rounded-[28px]",    // use R["2xl"] (rounded-4xl)
] as const;

/* -------------------------------------------------------------------------
 * HELPER: Get next smaller radius for nested element
 * Use when parent has radius X, you need child radius ≤ X.
 * -----------------------------------------------------------------------*/
export function nestedRadius(parent: RadiusTier): RadiusTier {
  if (parent === "full") return "full";
  const order: RadiusTier[] = ["none", "xs", "sm", "md", "lg", "xl", "2xl"];
  const idx = order.indexOf(parent);
  // One tier down: a 24px card holds 16px boxes, a 16px box holds 12px rows.
  return order[Math.max(0, idx - 1)];
}

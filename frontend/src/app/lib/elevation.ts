/**
 * Ritma Elevation & Layering Tokens
 * =================================
 * Single source of truth for shadows (depth) + z-index (layering).
 * Shadow values come from the approved "Token desain" board
 * (SPEC 4.11, 20 Des 2026).
 *
 * Architecture:
 *   - `E.*`         — Shadow tiers mapped onto the 3 Ritma levels (e.1–e.3)
 *   - `RING.*`      — Ritma lines (inset rings) used instead of shadows
 *   - `E_COMPONENT.*` — Pre-mapped shadow per component type
 *   - `Z.*`         — Z-index layering registry (11 semantic layers)
 *   - `Z_NUMERIC.*` — Numeric z-index values (for inline styles)
 *   - `BANNED_Z`    — Arbitrary z-values to refuse in code review
 *
 * Usage:
 *   import { E, E_COMPONENT, RING, Z } from "@/app/lib/elevation";
 *   import { cn } from "@/app/lib/utils";
 *
 *   // A card is separated by a line, not a shadow
 *   <div className={cn(RING.panel, "rounded-3xl bg-bg-panel")}>...</div>
 *
 *   // Popover and modal
 *   <div className={E_COMPONENT.popover}>...</div>
 *   <div className={cn(Z.modal, E_COMPONENT.modal, "fixed inset-0")}>...</div>
 *
 * Design principles:
 *   1. Ritma is almost flat: thin lines separate surfaces, not shadows.
 *   2. Only 3 shadow levels, defined in `src/styles/theme.css`:
 *        shadow-e1 — active sidebar menu: 0 1px 3px rgba(46,45,51,.07) + divider ring
 *        shadow-e2 — dropdown menu, popover: 0 8px 24px rgba(20,20,22,.12)
 *        shadow-e3 — modal, full panel on phones: 0 16px 48px rgba(20,20,22,.18)
 *   3. Dark mode: e.2 and e.3 become a border.control line (the component
 *      sets its background to bg.nested). This happens in the CSS variables.
 *   4. No colored glows. Buttons are flat.
 *   5. Z-index LOCKED to 11 semantic layers — no z-[9999] ad-hoc values.
 */

/* -------------------------------------------------------------------------
 * SHADOWS (Elevation tiers)
 *
 * The old 7 tiers are kept as names so existing imports compile, and map
 * onto the Ritma levels:
 *
 * | Tier | Class        | Ritma | Use case                                  |
 * |------|--------------|-------|-------------------------------------------|
 * | none | shadow-none  | —     | Flat (tables, inline chips)               |
 * | xs   | shadow-none  | —     | Flat: lines instead of shadows            |
 * | sm   | shadow-none  | —     | Card at rest: flat, uses its border line  |
 * | md   | shadow-e1    | e.1   | Active menu item, lifted item             |
 * | lg   | shadow-e2    | e.2   | Dropdown, popover, toast                  |
 * | xl   | shadow-e2    | e.2   | Floating panels, popovers                 |
 * | 2xl  | shadow-e3    | e.3   | Modals, drawers (maximum elevation)       |
 * | inner| shadow-none  | —     | Flat                                      |
 * -----------------------------------------------------------------------*/

export const E = {
  /** Flat — no shadow. */
  none: "shadow-none",

  /** Flat — Ritma uses lines instead of subtle shadows. */
  xs: "shadow-none",

  /** Card at rest — flat; the card's border line separates it. */
  sm: "shadow-none",

  /** e.1 — active sidebar menu item, lifted item. */
  md: "shadow-e1",

  /** e.2 — dropdown menu, popover, toast. */
  lg: "shadow-e2",

  /** e.2 — floating panels, large popovers. */
  xl: "shadow-e2",

  /** e.3 — modals, drawers, full panel on phones. */
  "2xl": "shadow-e3",

  /** Flat. */
  inner: "shadow-none",

  /* ---------- Ritma levels by name ---------- */
  e1: "shadow-e1",
  e2: "shadow-e2",
  e3: "shadow-e3",

  /* ---------- Former colored glows ---------- */
  /** Buttons are flat in Ritma: the former glows are no-ops. */
  glowPrimary: "shadow-none",
  glowSuccess: "shadow-none",
  glowWarning: "shadow-none",
  glowDestructive: "shadow-none",
  glowNeutral: "shadow-none",
  glowInfo: "shadow-none",
  glowAi: "shadow-none",
} as const;

export type ElevationTier = keyof typeof E;

/* -------------------------------------------------------------------------
 * RITMA LINES (inset rings) — the main separator instead of shadows.
 * An inset ring does not change the element's size.
 * -----------------------------------------------------------------------*/
export const RING = {
  /** Cards, tables, right panel, sidebar — border.panel. */
  panel: "ring-1 ring-inset ring-border-panel",
  /** Box inside a card — border.divider. */
  nested: "ring-1 ring-inset ring-border-divider",
  /** Outline button, white card — border.control. */
  control: "ring-1 ring-inset ring-border-control",
  /** Input and select — border.input (3 : 1). */
  input: "ring-1 ring-inset ring-border-input",
  /** Selected card or box — 2px action.ink. */
  selected: "ring-2 ring-inset ring-action-ink",
} as const;

/* -------------------------------------------------------------------------
 * PER-COMPONENT SHADOW (self-documenting)
 * -----------------------------------------------------------------------*/
export const E_COMPONENT = {
  /* ---------- Buttons (flat) ---------- */
  /** Solid primary button. */
  buttonPrimary: E.none,
  /** Solid success button. */
  buttonSuccess: E.none,
  /** Solid warning button. */
  buttonWarning: E.none,
  /** Solid destructive button. */
  buttonDestructive: E.none,
  /** Solid neutral button. */
  buttonNeutral: E.none,
  /** Soft/outline/ghost button. */
  buttonSoft: E.none,

  /* ---------- Containers (flat, separated by lines) ---------- */
  /** Card at rest. */
  card: E.none,
  /** Card on hover. */
  cardHover: E.e1,
  /** Hero card (featured). */
  cardHero: E.none,
  /** KPI card. */
  kpi: E.none,
  /** KPI on hover. */
  kpiHover: E.e1,

  /* ---------- Overlays ---------- */
  /** Dropdown menu content. */
  dropdown: E.e2,
  /** Popover content. */
  popover: E.e2,
  /** Tooltip. */
  tooltip: E.e2,
  /** Modal (max elevation). */
  modal: E.e3,
  /** Drawer (max elevation). */
  drawer: E.e3,
  /** Toast notification. */
  toast: E.e2,

  /* ---------- Form ---------- */
  /** Input at rest. */
  input: E.none,
  /** Input focus (focus ring handles it). */
  inputFocus: E.none,
  /** Switch thumb. */
  switchThumb: E.e1,

  /* ---------- Navigation ---------- */
  /** Sticky header (separated by a line). */
  header: E.none,
  /** Sidebar active item. */
  sidebarActiveItem: E.e1,
} as const;

/* -------------------------------------------------------------------------
 * Z-INDEX LAYERING REGISTRY
 *
 * Single ordered registry untuk semua z-index di app.
 * Setiap layer punya semantic name — NO arbitrary z-[9999] values.
 *
 * Layer order (bottom → top):
 *   0. base          — default stacking context
 *   1. below         — below normal flow (decorative bg)
 *   2. raised        — subtle elevation (sticky row highlight)
 *   3. dropdown      — dropdown menus, autocomplete
 *   4. sticky        — sticky headers, fixed toolbars
 *   5. fixed         — fixed elements (FAB, side nav mobile)
 *   6. header        — app header (sticky top)
 *   7. overlay       — modal backdrop, drawer overlay
 *   8. modal         — modal content, drawer content
 *   9. popover       — popover, dropdown ABOVE modal
 *  10. tooltip       — tooltip (always on top of popover)
 *  11. toast         — toast notifications (above everything)
 *  12. skipLink      — skip-to-content link (ABOVE toast when focused)
 * -----------------------------------------------------------------------*/
export const Z = {
  /** Below normal flow (decorative bg). */
  below: "z-[-1]",

  /** Default stacking context. */
  base: "z-0",

  /** Subtle raised (e.g., selected row highlight over table). */
  raised: "z-10",

  /** Dropdown menus, autocomplete, select options. */
  dropdown: "z-20",

  /** Sticky elements (filter bar, table header). */
  sticky: "z-30",

  /** Fixed chrome (app header). */
  header: "z-40",

  /** Modal/drawer backdrop overlay. */
  overlay: "z-50",

  /** Modal / drawer content (above their backdrop). */
  modal: "z-50",

  /** Popover / dropdown opened INSIDE a modal (must be above modal). */
  popover: "z-[60]",

  /** Tooltip (always on top of popovers). */
  tooltip: "z-[70]",

  /** Toast notifications (above everything). */
  toast: "z-[80]",

  /** Skip link (keyboard focus — must be above toast). */
  skipLink: "z-[100]",
} as const;

export type ZLayer = keyof typeof Z;

/* -------------------------------------------------------------------------
 * NUMERIC Z-INDEX VALUES (for inline style / JS)
 * -----------------------------------------------------------------------*/
export const Z_NUMERIC = {
  below: -1,
  base: 0,
  raised: 10,
  dropdown: 20,
  sticky: 30,
  header: 40,
  overlay: 50,
  modal: 50,
  popover: 60,
  tooltip: 70,
  toast: 80,
  skipLink: 100,
} as const;

/* -------------------------------------------------------------------------
 * BANNED PATTERNS (for lint / code review)
 * -----------------------------------------------------------------------*/
export const BANNED_Z = [
  "z-[100]",   // use Z.skipLink
  "z-[110]",   // arbitrary
  "z-[200]",   // arbitrary
  "z-[201]",   // arbitrary
  "z-[1000]",  // arbitrary legacy
  "z-[1001]",  // arbitrary
  "z-[1002]",  // arbitrary
  "z-[1010]",  // arbitrary
  "z-[2000]",  // arbitrary
  "z-[9999]",  // NUCLEAR — never use
] as const;

export const BANNED_SHADOWS = [
  "shadow-[0_0_8px_rgba(79,70,229,0.5)]",   // colored glow; Ritma is flat
  "shadow-[0_0_20px_rgba(var(--primary),0.05)]", // arbitrary; use E.e1–E.e3
] as const;

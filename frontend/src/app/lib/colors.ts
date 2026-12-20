/**
 * Ritma Color Tokens
 * ==================
 * Single source of truth for semantic color usage across the application.
 * Values come from the approved "Token desain" board (SPEC 4.11, 20 Des 2026).
 *
 * How it fits together:
 *   1. `COLOR_TOKENS` (below) holds the 29 Ritma colors as hex, light and dark.
 *   2. `src/styles/theme.css` declares the same values as CSS variables
 *      (`--ritma-bg-panel`, ...) on `:root` and `.dark`, and exposes them as
 *      Tailwind colors (`--color-bg-panel`). Token `bg.panel` therefore becomes
 *      the classes `bg-bg-panel`, `text-...`, `border-...`, and switches to its
 *      dark value automatically. No `dark:` variant is needed.
 *   3. `C` and `RITMA` below are class strings built on those Tailwind colors.
 *   `tests/ui/ritma-tokens.test.mjs` keeps 1 and 2 in sync.
 *
 * Usage:
 *   import { C, RITMA } from "@/app/lib/colors";
 *   import { cn } from "@/app/lib/utils";
 *
 *   // Status chip "baik": lime fill behind dark text
 *   <span className={cn(C.lime.bg, C.lime.text, "px-2 py-1 rounded-full")}>Naik 8,7%</span>
 *
 *   // The one primary button per screen
 *   <button className={cn(C.ink.solid, C.ink.solidText, "px-4 rounded-full")}>Simpan</button>
 *
 *   // Card
 *   <div className={cn(RITMA.bg.panel, "border", RITMA.border.panel)}>...</div>
 *
 * Design principles:
 *   1. Ritma roles: ink (charcoal), lime, neutral, danger, warning. There is no
 *      green, blue, violet, or teal. Status "baik" is a lime chip with charcoal
 *      text. A status always carries text, never color alone.
 *   2. Lime (`brand.lime`, #D8FD68) is allowed again (lime ban lifted in R1,
 *      approved 20 Des 2026). It is only used as a fill behind dark text:
 *      chips, the selected item, one highlight card per page, "Buka kasir".
 *      Never as text or a thin line on white (1.2 : 1).
 *   3. Lines separate surfaces, not shadows. Gray is only for states (pills,
 *      segmented buttons, selected rows, icon tiles, locked fields).
 *   4. One charcoal (`action.ink`) primary button per screen. In dark mode it
 *      flips to light (#ECECEF) with dark text.
 *   5. Prefer these tokens over raw Tailwind palette classes. Raw classes that
 *      still exist in components (`bg-slate-*`, `text-indigo-*`) move to tokens
 *      when each page is redesigned.
 *   6. Banned raw families: `red` `orange` `yellow` `green` `cyan` `sky`
 *      `purple` `fuchsia` `pink`. Use the Ritma tokens instead.
 *
 * Legacy families kept so existing imports compile (mapped in R1):
 *   - `primary` (was indigo)        → ink
 *   - `success` (was emerald)       → lime chip in light mode; neutral chip
 *     with light text in dark mode, because `success.text` is also used as
 *     plain text on dark panels where charcoal would be invisible
 *   - `warning` (was amber)         → warning
 *   - `destructive` (was rose)      → danger
 *   - `neutral` (was slate)         → neutral
 *   - `info` (was blue), `ai` (was violet), `inventoryAccent` (was teal)
 *                                   → neutral
 *   - role colors: owner → ink, cashier → lime, admin and inventory manager
 *     → neutral (Ritma does not color-code roles; the label says the role)
 */

/* -------------------------------------------------------------------------
 * The 29 Ritma colors (hex). Mirrors `src/styles/theme.css`.
 * Use the Tailwind classes for styling; use these values only where a class
 * cannot reach (chart libraries, inline SVG, canvas).
 * -----------------------------------------------------------------------*/
export const COLOR_TOKENS = {
  /* Permukaan */
  "bg.page": { light: "#FFFFFF", dark: "#141416" },
  "bg.frame": { light: "#FFFFFF", dark: "#1C1C1F" },
  "bg.panel": { light: "#FFFFFF", dark: "#1C1C1F" },
  "bg.nested": { light: "#FFFFFF", dark: "#26262A" },
  "bg.field": { light: "#FFFFFF", dark: "#26262A" },
  "bg.muted": { light: "#EEEDF2", dark: "#2C2C31" },
  "bg.readonly": { light: "#F1F1F3", dark: "#232327" },
  /* Garis */
  "border.panel": { light: "#E4E4E8", dark: "#2C2C31" },
  "border.control": { light: "#E0E0E0", dark: "#3A3A40" },
  "border.divider": { light: "#EBEBEE", dark: "#2A2A2F" },
  "border.input": { light: "#8E8E91", dark: "#74747C" },
  /* Teks */
  "text.primary": { light: "#000000", dark: "#F2F2F4" },
  "text.strong": { light: "#4A4A50", dark: "#C9C9CF" },
  "text.secondary": { light: "#66666A", dark: "#A2A2A9" },
  "text.display": { light: "#8E8E91", dark: "#7E7E85" },
  /* Merek dan aksi */
  "brand.lime": { light: "#D8FD68", dark: "#D8FD68" },
  "on.lime": { light: "#2E2D33", dark: "#2E2D33" },
  "action.ink": { light: "#2E2D33", dark: "#ECECEF" },
  "on.ink": { light: "#FFFFFF", dark: "#141416" },
  "focus.ring": { light: "#2E2D33", dark: "#D8FD68" },
  /* Status dan grafik */
  "danger.text": { light: "#C4272C", dark: "#FF8E92" },
  "danger.bg": { light: "#FDECEC", dark: "#3B1D20" },
  "warning.text": { light: "#8A5A00", dark: "#F0C266" },
  "warning.bg": { light: "#FEF3DC", dark: "#382C12" },
  "neutral.text": { light: "#4A4A50", dark: "#C9C9CF" },
  "neutral.bg": { light: "#EEEDF2", dark: "#2C2C31" },
  "chart.series": { light: "#2E2D33", dark: "#E4E4E8" },
  "chart.compare": { light: "#8E8E91", dark: "#7E7E85" },
  "chart.track": { light: "#E0E0E0", dark: "#3A3A40" },
} as const;

export type ColorTokenName = keyof typeof COLOR_TOKENS;

/** Hex value of a Ritma color for the given mode (charts, inline SVG). */
export function colorHex(token: ColorTokenName, mode: "light" | "dark" = "light"): string {
  return COLOR_TOKENS[token][mode];
}

/* -------------------------------------------------------------------------
 * The 29 Ritma colors as Tailwind classes, grouped like the board.
 * Each class switches to its dark value on its own.
 * -----------------------------------------------------------------------*/
export const RITMA = {
  bg: {
    /** Latar halaman. */
    page: "bg-bg-page",
    /** Sidebar (garis kanan border.panel). */
    frame: "bg-bg-frame",
    /** Kartu, tabel, panel kanan (bergaris border.panel). */
    panel: "bg-bg-panel",
    /** Kotak di dalam kartu (garis border.divider). */
    nested: "bg-bg-nested",
    /** Input dan tombol outline. */
    field: "bg-bg-field",
    /** Pil, segmented, baris terpilih, tile ikon. */
    muted: "bg-bg-muted",
    /** Kolom terkunci. */
    readonly: "bg-bg-readonly",
  },
  border: {
    /** Garis tepi kartu dan panel. */
    panel: "border-border-panel",
    /** Garis tombol outline dan kartu putih. */
    control: "border-border-control",
    /** Garis tabel dan pemisah. */
    divider: "border-border-divider",
    /** Garis input dan pilihan (3 : 1). */
    input: "border-border-input",
  },
  text: {
    /** Teks utama dan angka. */
    primary: "text-text-primary",
    /** Label kartu, teks sekunder penting. */
    strong: "text-text-strong",
    /** Keterangan, header tabel. */
    secondary: "text-text-secondary",
    /** Abu besar di judul dua warna, hanya untuk teks >= 24 px. */
    display: "text-text-display",
  },
  brand: {
    /** Lime: satu kartu sorotan, Buka kasir, naik. Hanya isian. */
    lime: "bg-brand-lime",
  },
  on: {
    /** Teks di atas lime. */
    lime: "text-on-lime",
    /** Teks di atas tombol utama. */
    ink: "text-on-ink",
  },
  action: {
    /** Satu tombol utama per layar, tombol bulat. */
    ink: "bg-action-ink",
  },
  focus: {
    /** Cincin fokus 2 px dengan jarak 2 px. */
    ring: "outline-2 outline-offset-2 outline-focus-ring",
  },
  danger: { text: "text-danger-text", bg: "bg-danger-bg" },
  warning: { text: "text-warning-text", bg: "bg-warning-bg" },
  neutral: { text: "text-neutral-text", bg: "bg-neutral-bg" },
  chart: {
    /** Batang dan garis utama. */
    series: "bg-chart-series",
    /** Pembanding, garis putus-putus. */
    compare: "border-chart-compare",
    /** Jalur batang porsi. */
    track: "bg-chart-track",
  },
} as const;

/* -------------------------------------------------------------------------
 * Semantic color families — each has the same 7 sub-variants:
 *   bg, text, border, solid, solidText, icon, ring
 * -----------------------------------------------------------------------*/

/** Ink (charcoal): the primary action, selected state, main chart series. */
const ink = {
  /** Soft surface: the gray pill used for the selected item. */
  bg: "bg-bg-muted",
  /** Charcoal text (light text in dark mode). */
  text: "text-action-ink",
  /** Chips have no visible border in Ritma; the fill carries the shape. */
  border: "border-transparent",
  /** The one primary button per screen. */
  solid: "bg-action-ink hover:bg-action-ink/90",
  /** Text on the solid button. */
  solidText: "text-on-ink",
  /** Icon accent. */
  icon: "text-action-ink",
  /** Focus ring. */
  ring: "ring-focus-ring",
} as const;

/**
 * Lime: status "baik", rises, the highlight card, "Buka kasir".
 * Always lime fill with charcoal text, in both modes. Only use `text` on top
 * of `bg`; for plain text on a panel use `C.success.text`.
 */
const lime = {
  bg: "bg-brand-lime",
  text: "text-on-lime",
  border: "border-transparent",
  solid: "bg-brand-lime hover:bg-brand-lime/90",
  solidText: "text-on-lime",
  icon: "text-on-lime",
  ring: "ring-focus-ring",
} as const;

/** Danger: habis, selisih, gagal, refund, errors, delete. */
const danger = {
  bg: "bg-danger-bg",
  text: "text-danger-text",
  /** Visible red line: also marks inputs with an error. */
  border: "border-danger-text",
  /** Inverted pair: same contrast as text on bg (5,0 : 1 / 6,9 : 1). */
  solid: "bg-danger-text hover:bg-danger-text/90",
  solidText: "text-danger-bg",
  icon: "text-danger-text",
  ring: "ring-danger-text",
} as const;

/** Warning: kritis, menunggu, model demo. */
const warning = {
  bg: "bg-warning-bg",
  text: "text-warning-text",
  border: "border-transparent",
  /** Inverted pair: same contrast as text on bg (5,4 : 1 / 8,2 : 1). */
  solid: "bg-warning-text hover:bg-warning-text/90",
  solidText: "text-warning-bg",
  icon: "text-warning-text",
  ring: "ring-warning-text",
} as const;

/** Neutral: chrome, borders, disabled, pesan ulang, terjadwal. */
const neutral = {
  bg: "bg-neutral-bg",
  text: "text-neutral-text",
  /** Card and panel line. */
  border: "border-border-panel",
  solid: "bg-action-ink hover:bg-action-ink/90",
  solidText: "text-on-ink",
  icon: "text-text-secondary",
  ring: "ring-focus-ring",
} as const;

export const C = {
  /* ---------- Ritma families (use these in new code) ---------- */
  ink,
  lime,
  danger,
  warning,
  neutral,

  /* ---------- Legacy names, mapped to Ritma in R1 ---------- */

  /** Was indigo. Now ink. */
  primary: ink,

  /**
   * Was emerald. Light mode: lime chip with charcoal text, exactly like the
   * board. Dark mode: `text` and `icon` are also used as plain text on dark
   * panels, where charcoal would be invisible and lime text is not allowed,
   * so they turn light and the chip turns neutral gray.
   */
  success: {
    bg: "bg-brand-lime dark:bg-bg-muted",
    text: "text-on-lime dark:text-text-primary",
    border: "border-transparent",
    solid: "bg-brand-lime hover:bg-brand-lime/90",
    solidText: "text-on-lime",
    icon: "text-on-lime dark:text-text-primary",
    ring: "ring-focus-ring",
  },

  /** Was rose. Now danger. */
  destructive: danger,

  /** Was blue. Ritma has no info color: neutral. */
  info: neutral,

  /** Was violet. Ritma has no AI color: neutral. */
  ai: neutral,

  /** Was teal (inventory manager role). Ritma has no role colors: neutral. */
  inventoryAccent: neutral,

  /* -----------------------------------------------------------------------
   * Role tokens. Ritma does not color-code roles; the role is always written
   * as text. Owner → ink, cashier → lime, admin and inventory → neutral.
   * ---------------------------------------------------------------------*/

  /** Role: Owner — ink. */
  roleOwner: {
    avatar: "bg-action-ink border-action-ink text-on-ink",
    badge: "bg-bg-muted text-action-ink border-transparent",
    solid: "bg-action-ink hover:bg-action-ink/90",
  },

  /** Role: Admin — neutral. */
  roleAdmin: {
    avatar: "bg-bg-muted border-border-control text-text-primary",
    badge: "bg-neutral-bg text-neutral-text border-transparent",
    solid: "bg-action-ink hover:bg-action-ink/90",
  },

  /** Role: Cashier — lime fill with charcoal text (both modes). */
  roleCashier: {
    avatar: "bg-brand-lime border-brand-lime text-on-lime",
    badge: "bg-brand-lime text-on-lime border-transparent",
    solid: "bg-brand-lime hover:bg-brand-lime/90",
  },

  /** Role: Inventory Manager — neutral. */
  roleInventory: {
    avatar: "bg-bg-muted border-border-control text-text-primary",
    badge: "bg-neutral-bg text-neutral-text border-transparent",
    solid: "bg-action-ink hover:bg-action-ink/90",
  },
} as const;

export type ColorToken = keyof typeof C;

/* -------------------------------------------------------------------------
 * Banned raw color families reference (for lint / code review).
 * `lime` was removed in R1: lime is the Ritma brand accent. Use the token
 * `brand-lime` (#D8FD68), not Tailwind's `lime-*` scale.
 * -----------------------------------------------------------------------*/
export const BANNED_COLOR_FAMILIES = [
  "red",     // use danger (`text-danger-text`, `bg-danger-bg`)
  "orange",  // use warning
  "yellow",  // use warning
  "green",   // use lime (status "baik")
  "cyan",    // use neutral
  "sky",     // use neutral
  "purple",  // use neutral
  "fuchsia", // use danger
  "pink",    // use danger
] as const;

/* -------------------------------------------------------------------------
 * Raw Tailwind families still present in components until each page is
 * redesigned. New code uses the Ritma tokens above instead.
 * -----------------------------------------------------------------------*/
export const ALLOWED_COLOR_FAMILIES = [
  "slate",   // legacy neutral chrome
  "indigo",  // legacy primary
  "emerald", // legacy success
  "amber",   // legacy warning
  "rose",    // legacy destructive
  "blue",    // legacy info
  "violet",  // legacy ai
  "teal",    // legacy inventory role
] as const;

/* -------------------------------------------------------------------------
 * Dark mode pairing helper for the legacy raw classes above.
 * Ritma tokens do not need it: their CSS variables switch in `.dark`.
 * -----------------------------------------------------------------------*/
export const DARK_MODE_PAIRING = {
  "50": "900/30",
  "100": "900/40",
  "200": "800/50",
  "300": "700",
  "400": "500",
  "500": "500",
  "600": "400",
  "700": "400",
  "800": "300",
  "900": "200",
} as const;

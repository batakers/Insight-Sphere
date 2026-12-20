/**
 * Ritma Typography Tokens
 * =======================
 * Single source of truth for all typography usage across the application.
 * Values come from the approved "Token desain" board (SPEC 4.11, 20 Des 2026).
 *
 * Usage:
 *   import { T } from "@/app/lib/typography";
 *   import { RITMA } from "@/app/lib/colors";
 *   import { cn } from "@/app/lib/utils";
 *
 *   <h1 className={cn(T.pageTitle, RITMA.text.primary)}>Riwayat transaksi</h1>
 *   <span className={cn(T.numberKpi, RITMA.text.primary)}>Rp 18,42 jt</span>
 *
 * Design principles:
 *   1. Three fonts, loaded by next/font in `app/layout.tsx`:
 *        - Bricolage Grotesque 400/800 (`font-display`): page titles, greetings
 *        - Geist 400/500 (`font-sans`, default): all UI text, numbers, tables
 *        - Geist Mono 400 (`font-mono`): SKU, transaction numbers, codes
 *      The logo is drawn, not typed.
 *   2. 11 type styles. Each size class (`text-display-lg`, `text-body`, ...)
 *      carries its line height (and letter spacing for display and KPI);
 *      they are defined in `src/styles/theme.css`.
 *   3. Weights: 400, 500, and 800 (display only). `font-extrabold` and
 *      `font-mono` are allowed since R1; `font-black` stays banned.
 *   4. Numbers are always tabular (`tabular-nums`, also set on <body>) so
 *      money columns line up.
 *   5. The smallest text is 11 px (`micro`), only for tags and axis labels.
 *      On phones, inputs use 16 px so Safari does not zoom (`T.input`).
 *   6. Sentence case. No uppercase labels, except codes (SKU, IDs).
 *
 * | Token      | Size / line | Font                   | Used for                          |
 * |------------|-------------|------------------------|-----------------------------------|
 * | displayXl  | 40 / 1.05   | Bricolage Grotesque 800| Sign-in screen title              |
 * | displayLg  | 36 / 1.05   | Bricolage Grotesque 800| Page title                        |
 * | displayMd  | 24 / 1.1    | Bricolage Grotesque 800| Large total, section title        |
 * | numberKpi  | 28 / 1.0    | Geist 500              | KPI card number                   |
 * | title      | 18 / 1.3    | Geist 500              | Right panel title                 |
 * | bodyLg     | 15 / 1.45   | Geist 500              | Large button, sign-in input       |
 * | body       | 14 / 1.45   | Geist 400              | Base text and table cells         |
 * | small      | 13 / 1.4    | Geist 400              | Filter row, descriptions          |
 * | caption    | 12 / 1.4    | Geist 400              | Input label, table header, sub row|
 * | micro      | 11 / 1.3    | Geist 500              | Status tag, axis label            |
 * | mono       | 12 / 1.4    | Geist Mono 400         | Transaction number, SKU, code     |
 */

/* -------------------------------------------------------------------------
 * The 11 Ritma type styles
 * -----------------------------------------------------------------------*/
const displayXl = "font-display text-display-xl font-extrabold";
const displayLg = "font-display text-display-lg font-extrabold";
const displayMd = "font-display text-display-md font-extrabold";
const numberKpi = "text-number-kpi font-medium tabular-nums";
const title = "text-title font-medium";
const bodyLg = "text-body-lg font-medium";
const body = "text-body font-normal";
const small = "text-small font-normal";
const caption = "text-caption font-normal";
const micro = "text-micro font-medium";
const mono = "font-mono text-mono font-normal";

export const T = {
  /* ---------- Ritma styles (use these in new code) ---------- */
  displayXl,
  displayLg,
  displayMd,
  numberKpi,
  title,
  bodyLg,
  body,
  small,
  caption,
  micro,
  mono,

  /** Page title of a redesigned page (36 px). Same as displayLg. */
  pageTitle: displayLg,

  /** Input text: 16 px on phones (no Safari zoom), `body` from md up. */
  input: "text-base md:text-body font-normal",

  /* ---------- Legacy names, mapped to Ritma in R1 ---------- */

  /**
   * Old page title, also used for card and modal titles → displayMd (24 px,
   * same size as before, so R1 does not change layouts). Redesigned pages
   * use `T.pageTitle` (36 px) instead.
   */
  h1: displayMd,

  /** Modal / section title → title. */
  h2: title,

  /** Card / subsection header → bodyLg. */
  h3: bodyLg,

  /** Mini section label inside cards → small, medium weight. */
  h4: "text-small font-medium",

  /** Secondary / supporting text → small. */
  bodySm: small,

  /** Inline emphasis within body copy → body, medium weight. */
  bodyEmphasis: "text-body font-medium",

  /** Form field labels, table column headers → caption. */
  label: caption,

  /* `caption` (meta info: timestamp, sub-label, hint) is the Ritma caption. */
  /* `micro` (status badges, chips) is the Ritma micro. */

  /** Dashboard hero number → numberKpi. */
  kpiHero: numberKpi,

  /** Summary card number → numberKpi. */
  kpiCard: numberKpi,

  /** Default numeric table cell → body, tabular. */
  dataMd: "text-body font-normal tabular-nums",

  /** Compact numeric display → caption, tabular. */
  dataSm: "text-caption font-normal tabular-nums",

  /** Totals row, highlighted metric cells → body, medium weight, tabular. */
  dataEmphasis: "text-body font-medium tabular-nums",

  /** SKU, transaction ID, version string → mono, uppercase like codes. */
  code: `${mono} uppercase`,

  /** Primary CTA label → bodyLg. */
  buttonLg: bodyLg,

  /** Secondary / inline button label → small, medium weight. */
  buttonSm: "text-small font-medium",
} as const;

export type TypographyToken = keyof typeof T;

/* -------------------------------------------------------------------------
 * Banned patterns reference (for lint / documentation)
 * -----------------------------------------------------------------------*/
export const BANNED_PATTERNS = [
  "text-[7px]",   // below the 11 px floor
  "text-[8px]",   // below the 11 px floor
  "text-[9px]",   // below the 11 px floor
  "text-[10px]",  // below the 11 px floor
  "text-[11px]",  // use T.micro
  "text-[12px]",  // use T.caption
  "text-[13px]",  // use T.small
  "font-black",   // Ritma uses 800 (font-extrabold) for display
] as const;

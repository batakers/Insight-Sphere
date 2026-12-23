/**
 * InsightSphere Form Tokens
 * ===========================
 * Single source of truth untuk input, radio, switch, dan helper text.
 *
 * Architecture:
 *   - `INPUT.*`  — Input base + size tiers + state modifiers
 *   - `RADIO.*`  — Radio base + states
 *   - `SWITCH.*` — Switch track + thumb + states
 *   - `HELPER.*` — Helper/hint text
 *   - `FOCUS.*`  — Focus ring presets (standalone, reusable)
 *
 * Usage:
 *   import { INPUT } from "@/app/lib/forms";
 */

/* -------------------------------------------------------------------------
 * FOCUS RING PRESETS (field-specific — paired with bordered inputs)
 *
 * @deprecated Prefer `A11Y.focusRing.*` from `@/app/lib/a11y` for standalone
 * focus rings. This `FOCUS.*` object is retained for backward compatibility
 * and contains input-specific patterns (border + ring combo) that pair with
 * bordered fields like `<input>`, `<textarea>`, `<select>`.
 *
 * Decision rubric:
 *   - Button / icon button / link?  → `A11Y.focusRing.default`
 *   - Bordered input / textarea?    → `FOCUS.ring` (border-color + ring combo)
 *   - Colored bg (indigo-600)?      → `A11Y.focusRing.onSolid`
 *   - Dark chrome (sidebar)?        → `A11Y.focusRing.onDark`
 * -----------------------------------------------------------------------*/
export const FOCUS = {
  /** Default focus ring for bordered inputs: indigo-500 border + 20% ring. */
  ring:
    "focus:outline-none focus:border-indigo-500 " +
    "focus-visible:ring-2 focus-visible:ring-indigo-500/20",

  /** Destructive/error focus ring: rose-500. */
  ringError:
    "focus:outline-none focus:border-rose-500 " +
    "focus-visible:ring-2 focus-visible:ring-rose-500/20",

  /** Success focus ring: emerald-500. */
  ringSuccess:
    "focus:outline-none focus:border-emerald-500 " +
    "focus-visible:ring-2 focus-visible:ring-emerald-500/20",
} as const;

/* -------------------------------------------------------------------------
 * INPUT (text, email, password, number, tel, search, url, date)
 * -----------------------------------------------------------------------*/
export const INPUT = {
  /** Base input: border + bg + text + placeholder + focus + disabled. */
  base:
    "w-full rounded-xl transition-colors " +
    "border border-slate-200 dark:border-slate-700 " +
    "bg-white dark:bg-slate-900 " +
    "text-slate-900 dark:text-slate-100 " +
    "placeholder:text-slate-400 dark:placeholder:text-slate-500 " +
    "focus:outline-none focus:border-indigo-500 " +
    "focus-visible:ring-2 focus-visible:ring-indigo-500/20 " +
    "disabled:opacity-50 disabled:cursor-not-allowed " +
    "disabled:bg-slate-50 dark:disabled:bg-slate-800",

  /** Size tiers (height + padding + text size). */
  size: {
    /** Compact: h-9 (36px), text-xs — for inline filters, dense forms. */
    sm: "h-9 px-3 text-xs",
    /** Default: h-10 (40px), text-sm — standard form. */
    md: "h-10 px-4 text-sm",
    /** Large: h-11 (44px), text-sm — primary CTA forms (login). */
    lg: "h-11 px-4 text-sm",
  },

  /** Error state modifier: rose border + ring. */
  error:
    "border-rose-500 dark:border-rose-500 " +
    "focus:border-rose-500 focus-visible:ring-rose-500/20",

  /** Success state modifier: emerald border + ring. */
  success:
    "border-emerald-500 dark:border-emerald-500 " +
    "focus:border-emerald-500 focus-visible:ring-emerald-500/20",

  /** Readonly state: bg-slate-50 + no opacity. */
  readonly: "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400",
} as const;

/* -------------------------------------------------------------------------
 * RADIO
 * -----------------------------------------------------------------------*/
export const RADIO = {
  base:
    "size-4 rounded-full transition-colors " +
    "border border-slate-300 dark:border-slate-600 " +
    "text-indigo-600 " +
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20 " +
    "disabled:opacity-50 disabled:cursor-not-allowed",

  error: "border-rose-500 focus-visible:ring-rose-500/20",
} as const;

/* -------------------------------------------------------------------------
 * SWITCH (custom toggle)
 * -----------------------------------------------------------------------*/
export const SWITCH = {
  /** Track base (apply `on` or `off` state). */
  base:
    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full " +
    "transition-colors cursor-pointer " +
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/20 " +
    "disabled:opacity-50 disabled:cursor-not-allowed",

  /** On state: indigo background. */
  on: "bg-indigo-600",

  /** Off state: slate background. */
  off: "bg-slate-200 dark:bg-slate-700",

  /** Thumb (white circle). */
  thumb:
    "inline-block size-4 transform rounded-full bg-white shadow-sm " +
    "transition-transform",

  /** Thumb on-state position (right). */
  thumbOn: "translate-x-6",

  /** Thumb off-state position (left). */
  thumbOff: "translate-x-1",
} as const;

/* -------------------------------------------------------------------------
 * HELPER TEXT (hint, description)
 * -----------------------------------------------------------------------*/
export const HELPER = {
  /** Default helper text: muted, small. */
  base: "text-xs text-slate-500 dark:text-slate-400",

  /** With icon (info). */
  withIcon: "text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1",
} as const;

/* -------------------------------------------------------------------------
 * SUCCESS TEXT (validation success — optional, rare)
 * -----------------------------------------------------------------------*/
export const SUCCESS_TEXT = {
  base: "text-xs font-medium text-emerald-600 dark:text-emerald-400",
  withIcon:
    "text-xs font-medium text-emerald-600 dark:text-emerald-400 " +
    "flex items-start gap-1",
} as const;

/* -------------------------------------------------------------------------
 * Type exports
 * -----------------------------------------------------------------------*/
export type InputSize = keyof typeof INPUT.size;

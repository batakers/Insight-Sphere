/**
 * Layers of the screen, from low to high. A component picks its layer here and
 * never writes its own `z-[..]` (ESLint).
 *
 * Shadows are three Tailwind classes from `src/styles/theme.css`: `shadow-e1`
 * (active menu), `shadow-e2` (popover), and `shadow-e3` (modal). Everything
 * else is separated by a line (SPEC 4.11).
 */
export const Z = {
  /** Above its own neighbours, such as a sticky column. */
  raised: "z-10",
  /** Top bar. */
  header: "z-40",
  /** Dimmed page behind a dialog or sheet. */
  overlay: "z-50",
  /** Dialog or sheet. */
  modal: "z-50",
  /** Menu or popover, also when it opens inside a dialog. */
  popover: "z-[60]",
  /** Toast. */
  toast: "z-[80]",
  /** Skip link: above everything while it has the focus. */
  skipLink: "z-[100]",
} as const;

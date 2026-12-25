/**
 * Type styles of Ritma (SPEC 4.11). Each size class carries its line height
 * and is defined in `src/styles/theme.css`. Page titles use Bricolage
 * Grotesque, everything else Geist, and codes Geist Mono; `app/layout.tsx`
 * loads all three.
 */
export const T = {
  /** 40 px: title of a sign-in screen. */
  displayXl: "font-display text-display-xl font-extrabold",
  /** 24 px on phones, 36 px from 768 px: page title. */
  pageTitle: "font-display text-display-md font-extrabold md:text-display-lg",
  /** 24 px: large total, title of a status page. */
  displayMd: "font-display text-display-md font-extrabold",
  /** 24 px on phones, 28 px from 768 px: number of a KPI card. */
  numberKpi: "text-display-md md:text-number-kpi font-medium tabular-nums",
  /** 18 px: title of a card or panel. */
  title: "text-title font-medium",
  /** 14 px: base text and table cells. */
  body: "text-body font-normal",
  bodyEmphasis: "text-body font-medium",
  /** 13 px: filter row, descriptions. */
  small: "text-small font-normal",
  /** 12 px: labels, table header, second line. */
  caption: "text-caption font-normal",
  /** 11 px: tags and axis labels, the smallest text there is. */
  micro: "text-micro font-medium",
  /** Codes, such as an error number. */
  code: "font-mono text-mono font-normal uppercase",
  /** 16 px on phones, so Safari does not zoom in; `body` from 768 px. */
  input: "text-base md:text-body font-normal",
} as const;

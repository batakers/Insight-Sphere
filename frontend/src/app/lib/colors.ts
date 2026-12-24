/**
 * The 29 Ritma colors as hex, light and dark (SPEC 4.11). `src/styles/theme.css`
 * declares the same values as CSS variables and Tailwind colors, so components
 * write `bg-bg-panel` or `text-text-secondary` and get the dark value on their
 * own. Use these values only where a class cannot reach, such as the color of
 * the browser bar. `tests/ui/ritma-tokens.test.mjs` keeps both in sync.
 *
 * Lime is only a fill behind dark text, never a text or a thin line on white
 * (1.2 : 1). Red is for problems only, and a status always has words.
 */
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

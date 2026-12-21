/**
 * Ritma status screens: 404, 403, and the error page
 * ==================================================
 * Replaces the old indigo cards with blurred ornaments and the "InsightSphere —
 * Sistem Aktif" footer (cek sisa desain lama, 21 Des 2026). One centered card
 * on the page background: a large grey code, an icon, a title, one sentence,
 * and pill buttons styled like the sign-in screens (`AUTH.primary` and
 * `AUTH.secondary`). Ritma tokens only (SPEC 4.11).
 *
 * Usage:
 *   import { STATUS_PAGE } from "@/app/lib/status-page-ui";
 *   <div className={STATUS_PAGE.root}>…</div>
 */

import { SAFE_AREA } from "@/app/lib/layout";
import { T } from "@/app/lib/typography";

/** Keyboard focus ring, same as the sign-in screens. */
const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const PILL =
  "pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 [&_svg]:size-4 " + FOCUS;

const ICON_BOX = "mx-auto mt-5 mb-5 flex size-14 items-center justify-center rounded-2xl [&_svg]:size-7";

export const STATUS_PAGE = {
  /**
   * Centered in the content area. These pages usually render inside the app
   * shell (below the top bar), so no full-screen height: that only added a
   * scroll (`min-h-screen` before).
   */
  root: "flex flex-1 flex-col items-center justify-center bg-bg-page px-4 py-16 text-text-primary " + SAFE_AREA.x,
  card: "w-full max-w-md rounded-3xl border border-border-panel bg-bg-panel p-8 text-center sm:p-10",
  /** The big "404" / "403": display font, quiet grey, hidden from screen readers. */
  code: `${T.pageTitle} text-8xl leading-none text-text-display select-none tabular-nums`,
  /** Neutral icon square (404). */
  icon: `${ICON_BOX} bg-bg-muted text-text-strong`,
  /** Problem icon square (403, error). */
  iconDanger: `${ICON_BOX} bg-danger-bg text-danger-text`,
  title: `${T.h1} text-text-primary`,
  desc: `${T.body} mt-2 text-text-secondary`,
  /** Error reference for support, e.g. "ID error: 3f9c…". */
  digest: `${T.code} mt-3 text-text-secondary break-all`,
  actions: "mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center",
  /** Charcoal pill: the main way out. */
  primary: `${PILL} ${T.buttonLg} bg-action-ink text-on-ink hover:opacity-90`,
  /** Outlined pill: the second way out. */
  secondary: `${PILL} ${T.body} border border-border-control bg-bg-panel text-text-primary hover:bg-bg-muted`,
} as const;

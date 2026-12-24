/**
 * Ritma sign-in screens (R3, SPEC 7 Tahap 1R)
 * ===========================================
 * Class strings for the public screens: Masuk, kode 2FA, Lupa PIN, Atur PIN
 * baru, and Terima undangan (boards Masuk, Masuk2FA, LupaPIN, PINBaru, and
 * TerimaUndangan in the canvas).
 *
 * Layout: a charcoal brand panel on the left with the "ri" symbol and the
 * lime ball, the form on the right. Below 1024 px the panel shrinks to a
 * band above the form (logo, controls, and the one-line tagline).
 *
 * The brand panel is a `.dark` scope: every Ritma token inside it resolves to
 * its dark value, so the logo turns cream with a lime ball ("di atas arang",
 * SPEC 4.11), text is light, and the focus ring is lime. Its fill is
 * `on.lime` (#2E2D33), the brand charcoal that stays the same in both modes.
 *
 * Usage:
 *   import { AUTH } from "@/app/lib/auth-screen";
 *   <h1 className={AUTH.title}>Masuk</h1>
 */

import { SAFE_AREA } from "@/app/lib/layout";
import { T } from "@/app/lib/typography";

export const AUTH = {
  /* ---------- Frame ---------- */
  /** Whole screen: all four safe-area insets (public pages had none in R2). */
  root:
    "mx-auto flex min-h-dvh w-full max-w-360 flex-col bg-bg-page text-text-primary lg:flex-row " +
    SAFE_AREA.all,

  /** Charcoal brand panel. Add the `dark` class next to it (see above). */
  brand:
    "relative flex shrink-0 flex-col justify-between gap-4.5 overflow-hidden rounded-4xl bg-on-lime text-text-primary " +
    "mx-3 mt-3 px-6 py-5.5 " +
    "lg:m-4 lg:mr-0 lg:min-h-[calc(100dvh-2rem)] lg:flex-[1_1_520px] lg:gap-8 lg:px-10 lg:py-9",
  /** Logo on the left, theme and language on the right. */
  brandTop: "flex items-start justify-between gap-3",
  /** Word logo: 32 px tall on phones, 44 px on desktop (board). */
  brandLogo: "h-8 w-auto lg:h-11",
  /** Big "ri" symbol (desktop only, 300 px). */
  brandSymbol: "hidden h-75 w-auto lg:block",
  /** Muted letters of the big symbol; the ball stays lime. */
  brandSymbolLetters: "fill-text-primary/15",
  /** Two-line tagline: 24 px on phones, 40 px on desktop. */
  tagline: "m-0 max-w-130 font-display text-display-md font-extrabold lg:text-display-xl",

  /** Form side. */
  main: "flex flex-1 items-center justify-center px-5 py-7 lg:flex-[1_1_420px] lg:px-6 lg:py-10",
  /** 400 px form column. */
  column: "flex w-full max-w-100 flex-col gap-5",

  /* ---------- Text ---------- */
  /** Screen title: Bricolage 40 px (display.xl). */
  title: `m-0 ${T.displayXl} text-text-primary`,
  /** Line under the title (15 px, text.strong). */
  subtitle: "mt-2 mb-0 text-body-lg font-normal text-text-strong",
  /** Hint under a field (12 px). */
  hint: "mt-2 mb-0 text-caption text-text-secondary",
  /** Tabular secondary text, e.g. the 2FA countdown. */
  meta: "text-small text-text-secondary tabular-nums",

  /* ---------- Fields ---------- */
  /** On top of `Input`: 52 px. */
  input: "h-13 text-body-lg font-normal",

  /** PIN or code: real input stretched invisibly over the boxes. */
  pinWrap: "relative",
  pinInput:
    "absolute inset-0 h-full w-full cursor-text appearance-none rounded-xl border-0 bg-transparent p-0 " +
    "text-transparent caret-transparent opacity-0 outline-none",
  pinBoxes: "flex gap-2",
  pinBox:
    "flex h-13.5 min-w-0 flex-1 items-center justify-center rounded-xl border border-border-input bg-bg-field " +
    "font-sans text-display-md font-medium text-text-primary tabular-nums",
  /** The box that receives the next digit while the field has focus. */
  pinBoxCurrent: "border-2 border-action-ink",
  pinBoxInvalid: "border-danger-text",
  /** Filled-digit dot (11 px). */
  pinDot: "size-2.75 rounded-full bg-text-primary",

  /* ---------- Buttons and links ---------- */
  /** Row under the main button: link left, countdown right. */
  linkRow: "flex flex-wrap items-center justify-between gap-3",

  /* ---------- Boxes ---------- */
  /** Plain information box (16 px corners). */
  info: "rounded-2xl border border-border-panel bg-bg-panel px-4 py-3.5 text-body text-text-primary",
  /** Invite details: role, branch, deadline. */
  details: "flex flex-col gap-1.5 rounded-2xl border border-border-panel bg-bg-panel px-4 py-3 text-body",
  detailRow: "flex justify-between gap-2",
  detailLabel: "text-text-secondary",
  detailValue: "text-right text-text-primary tabular-nums",
  /** Account chip on the 2FA step. */
  account:
    "inline-flex items-center gap-2.5 self-start rounded-full border border-border-panel bg-bg-panel py-1.5 pr-4 pl-1.5 text-body",
  accountAvatar:
    "flex size-8 items-center justify-center rounded-full bg-brand-lime font-medium text-on-lime uppercase",

  noticeInfo: "flex items-start gap-3 rounded-2xl border border-border-panel bg-bg-panel px-4 py-3.5 text-body",
  noticeIcon: "flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-lime text-on-lime",

  /** Tombol masuk demo (SPEC 4.14), di atas formulir. */
  demo: "flex flex-col gap-3 rounded-2xl border border-border-panel bg-bg-panel p-4",
  demoTitle: "m-0 text-body-lg font-medium text-text-primary",
  demoHelp: "mt-0.5 mb-0 text-small text-text-secondary",
  demoButtons: "flex flex-col gap-2",

  /** New PIN checklist. */
  checks: "-mt-1.5 mb-0 flex list-none flex-col gap-2 p-0",
  check: "flex items-center gap-2 text-small",
  checkDone: "text-text-primary",
  checkTodo: "text-text-secondary",
  checkIconDone: "flex size-4.5 items-center justify-center rounded-full bg-on-lime text-brand-lime",
  checkIconTodo: "size-4.5 rounded-full border-[1.5px] border-border-input",
} as const;

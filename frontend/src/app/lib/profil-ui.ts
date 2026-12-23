/**
 * Profil class tokens (Ritma, R9)
 * ===============================
 * Class strings for the Profil board ("Profil" in the canvas): header with
 * Keluar, the Data diri and Keamanan cards, Riwayat masuk, and the sheet that
 * holds Ganti PIN and the 2FA steps. Built only on the Ritma Tailwind tokens
 * from `src/styles/theme.css`, like `beranda-ui.ts`.
 *
 * Breakpoints follow R2: phone < 768 px (one column), tablet 768-1023 px, and
 * the sidebar from 1024 px. The sheet covers the whole phone and tablet screen
 * with all safe-area insets, and becomes a right panel from 1024 px (the
 * "Verifikasi 2 langkah" panel on the board). Touch targets are 44 px.
 */
import { SAFE_AREA } from "@/app/lib/layout";

/** Keyboard focus ring (charcoal, lime in dark mode). */
const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** Sheet sides: 16 px or the notch on phones, 24 px on tablets, 20 px in the desktop panel. */
const SHEET_X = `${SAFE_AREA.x} ${SAFE_AREA.xMd} lg:pl-5 lg:pr-5`;

export const PROFIL = {
  /** Page column: header, error note, cards. One column at every width (board). */
  page: "flex flex-col gap-3 pb-4 md:gap-4",
  cards: "grid grid-cols-1 items-start gap-3 md:gap-4",

  /* ---------- Header ---------- */
  header: "flex flex-wrap items-end justify-between gap-3 md:gap-4",
  /** "Profil": Bricolage 800, 24 px on phones, 36 px from tablet up. */
  title: "m-0 font-display text-display-md font-extrabold md:text-display-lg",
  facts: "mt-1 mb-0 text-small text-text-secondary tabular-nums md:mt-1.5 md:text-body",

  /* ---------- Buttons ---------- */
  /** Outline pill (Keluar, Ganti PIN, Coba lagi): 44 px touch target. */
  outlineButton:
    "pressable inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full " +
    "border border-border-control bg-bg-panel px-4 text-small font-medium text-text-primary " +
    "hover:bg-bg-muted disabled:cursor-not-allowed disabled:opacity-60 " +
    FOCUS,
  /** The one charcoal button of a sheet (46 px, board `.pri`). */
  primaryButton:
    "pressable inline-flex min-h-11.5 items-center justify-center gap-1.5 rounded-full bg-action-ink px-4.5 " +
    "text-body font-medium text-on-ink hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 " +
    FOCUS,
  /** Outline button inside a sheet footer (46 px, board `.btn`). */
  secondaryButton:
    "pressable inline-flex min-h-11.5 items-center justify-center gap-1.5 rounded-full border border-border-control " +
    "bg-bg-panel px-4 text-body text-text-primary hover:bg-bg-muted disabled:cursor-not-allowed disabled:opacity-60 " +
    FOCUS,
  /** Underlined text button with a 44 px touch area ("Pakai kode cadangan"). */
  linkButton:
    "inline-flex min-h-11 cursor-pointer items-center self-start border-0 bg-transparent p-0 text-body " +
    "text-text-primary underline underline-offset-3 hover:text-text-strong " +
    FOCUS,

  /* ---------- Cards ---------- */
  card: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel p-4 md:px-5 md:py-4.5",
  cardTight: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel px-2 pt-4 pb-2 md:px-4",
  cardHead: "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2",
  /** Card title (board `.ct`: 14 px, 500). */
  cardTitle: "m-0 text-body font-medium",
  cardNote: "text-small text-text-secondary",
  help: "mt-1.5 mb-0 text-caption leading-snug text-text-secondary",

  /* ---------- Data diri ---------- */
  identity: "flex flex-wrap items-center gap-3.5",
  /** Initial on lime (board avatar). There is no photo upload API yet. */
  avatar:
    "flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-lime font-display " +
    "text-display-md font-extrabold text-on-lime uppercase md:size-16",
  fields: "mt-4 grid grid-cols-1 gap-x-3.5 gap-y-3.5 md:grid-cols-2",
  label: "mb-1.5 block text-caption text-text-strong",
  /** 44 px text input (16 px on touch screens, globals.css). */
  input:
    "block h-11 w-full rounded-xl border border-border-input bg-bg-field px-3.5 text-body text-text-primary " +
    "placeholder:text-text-secondary aria-invalid:border-danger-text disabled:border-transparent disabled:bg-bg-readonly disabled:text-text-strong " +
    FOCUS,
  /** Locked field (username): grey fill and a lock, not an input box. */
  readonly: "flex h-11 items-center gap-2 rounded-xl bg-bg-readonly px-3.5 text-body text-text-strong",
  fieldError: "mt-1.5 mb-0 text-caption text-danger-text",
  formFoot: "mt-4 flex flex-wrap items-center justify-end gap-3",

  /* ---------- Keamanan ---------- */
  rows: "mt-1.5 flex flex-col",
  row:
    "flex min-h-14 flex-wrap items-center justify-between gap-x-3.5 gap-y-2 border-b border-border-divider py-2 " +
    "last:border-b-0",
  rowText: "min-w-0 flex-1 basis-56 text-body",
  rowSub: "mt-0.5 block text-caption text-text-secondary",
  rowEnd: "flex flex-wrap items-center gap-2",
  tagOn: "rounded-full bg-brand-lime px-2.5 py-1 text-micro text-on-lime",
  tagOff: "rounded-full bg-bg-muted px-2.5 py-1 text-micro text-text-strong",

  /* ---------- Riwayat masuk ---------- */
  /** Table from 768 px; a list on phones. */
  tableWrap: "hidden overflow-x-auto md:block",
  table: "mt-1 w-full min-w-130 border-separate border-spacing-0 text-body",
  th: "border-b border-border-divider px-2 py-2.5 text-left align-bottom text-caption font-normal text-text-secondary",
  td: "border-b border-border-divider px-2 py-2.5 align-middle [tr:last-child>&]:border-b-0",
  list: "m-0 flex list-none flex-col p-0 md:hidden",
  listItem: "flex flex-col gap-0.5 border-b border-border-divider px-2 py-2.5 last:border-b-0",
  listTop: "flex items-center justify-between gap-2 text-body",
  listSub: "text-caption text-text-secondary",
  resultPlain: "text-text-strong",
  resultMuted: "text-text-secondary",
  resultWarning: "rounded-full bg-warning-bg px-2 py-0.75 text-micro whitespace-nowrap text-warning-text",
  empty: "px-2 pt-1 pb-3 text-body text-text-secondary",

  /* ---------- States ("Keadaan layar") ---------- */
  errorNote: "flex flex-wrap items-center gap-3 rounded-2xl bg-danger-bg py-2.5 pr-3 pl-4 text-body text-text-primary",
  errorDot: "size-2 shrink-0 rounded-full bg-danger-text",
  /** Inline error inside a form or sheet (announced, role="alert"). */
  formError: "flex items-start gap-3 rounded-2xl bg-danger-bg px-4 py-2.5 text-body text-text-primary",
  /** Server-confirmed message (role="status"). */
  saved: "flex items-center gap-2.5 text-small text-text-primary",
  savedIcon: "flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-lime text-on-lime",
  skeletonBlock: "block rounded-lg bg-bg-muted motion-safe:animate-pulse",
  /** Old rows while their reload failed: dimmed, like old numbers on Beranda. */
  stale: "opacity-55 transition-opacity",

  /* ---------- Sheet: full screen below 1024 px, right panel from 1024 px ---------- */
  overlay:
    "fixed inset-0 bg-bg-page lg:bg-on-lime/40 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 " +
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-120",
  sheet:
    "fixed inset-0 flex flex-col bg-bg-page text-text-primary outline-none " +
    "pt-[env(safe-area-inset-top,0px)] " +
    "lg:inset-y-3 lg:right-3 lg:left-auto lg:w-105 lg:rounded-3xl lg:border lg:border-border-panel lg:bg-bg-panel " +
    "lg:pt-0 lg:shadow-e3 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 " +
    "lg:data-[state=open]:slide-in-from-right-8 " +
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-120",
  sheetHead: `flex shrink-0 items-start justify-between gap-2.5 pt-3 pb-2 lg:pt-5 ${SHEET_X}`,
  sheetTitle: "m-0 text-title font-medium",
  sheetMeta: "mt-1 mb-0 text-small text-text-secondary tabular-nums",
  /** Round close button (board `.x`), 44 px. */
  sheetClose:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted text-action-ink " +
    "hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 " +
    FOCUS,
  sheetBody: `min-h-0 flex-1 overflow-y-auto overscroll-contain ${SHEET_X}`,
  /** Centered column on tablets, full width in the desktop panel. */
  sheetColumn: "mx-auto flex w-full max-w-xl flex-col gap-4 py-2 lg:max-w-none",
  sheetFoot:
    `shrink-0 border-t border-border-divider pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:pb-5 ${SHEET_X}`,
  sheetActions: "mx-auto flex w-full max-w-xl flex-wrap gap-2 lg:max-w-none [&>*]:flex-1",

  /* ---------- 2FA steps ---------- */
  steps: "m-0 flex list-none gap-1.5 p-0",
  step: "flex flex-1 flex-col gap-1.5 text-caption text-text-secondary",
  stepCurrent: "font-medium text-text-primary",
  stepDone: "text-text-primary",
  stepBar: "block h-1 rounded-full bg-border-control",
  stepBarDone: "bg-action-ink",
  stepBarCurrent: "bg-brand-lime ring-1 ring-inset ring-on-lime",
  box: "rounded-2xl border border-border-panel bg-bg-panel px-3.5 py-3 text-body leading-normal",
  qrBox: "flex flex-wrap items-center gap-3.5 rounded-2xl border border-border-panel bg-bg-panel p-3.5",
  /** The QR PNG has its own white quiet zone, so it reads in dark mode too. */
  qrImage: "size-32 shrink-0 rounded-xl [image-rendering:pixelated]",
  qrSkeleton: "size-32 shrink-0 rounded-xl bg-bg-muted motion-safe:animate-pulse",
  qrText: "flex min-w-32 flex-1 flex-col gap-1.5",
  secret: "font-mono text-small tracking-wide break-all text-text-primary",
  codes:
    "m-0 grid list-none grid-cols-2 gap-x-3 gap-y-2 rounded-2xl border border-border-panel bg-bg-panel p-3.5 " +
    "font-mono text-body tabular-nums",
  codeActions: "flex flex-wrap gap-2",
  check: "flex min-h-11 cursor-pointer items-center gap-3 text-body",
  checkbox: "size-5 shrink-0 cursor-pointer accent-action-ink",
} as const;

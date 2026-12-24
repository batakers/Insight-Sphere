/**
 * Profil class tokens (Ritma, R9)
 * ===============================
 * Class strings for the Profil board ("Profil" in the canvas): header with
 * Keluar, the Data diri and Keamanan cards, Riwayat masuk, and the sheet that
 * holds Ganti PIN and the 2FA steps. Built only on the Ritma Tailwind tokens
 * from `src/styles/theme.css`, like `beranda-ui.ts`.
 *
 * Phone < 768 px: one column, and the sheet comes from the bottom. From 768 px
 * the sheet is a panel on the right (the "Verifikasi 2 langkah" board). Touch
 * targets are 44 px.
 */

export const PROFIL = {
  /** Page column: header, error note, cards. One column at every width (board). */
  page: "flex flex-col gap-3 pb-4 md:gap-4",
  cards: "grid grid-cols-1 items-start gap-3 md:gap-4",

  /* ---------- Header ---------- */
  header: "flex flex-wrap items-end justify-between gap-3 md:gap-4",
  /** "Profil": Bricolage 800, 24 px on phones, 36 px from tablet up. */
  title: "m-0 font-display text-display-md font-extrabold md:text-display-lg",
  facts: "mt-1 mb-0 text-small text-text-secondary tabular-nums md:mt-1.5 md:text-body",

  /* ---------- Cards ---------- */
  cardHead: "flex flex-wrap items-center justify-between gap-x-3 gap-y-1",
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
  formFoot: "mt-4 flex flex-wrap items-center justify-end gap-3",

  /* ---------- Keamanan ---------- */
  rows: "mt-1.5 flex flex-col",
  row:
    "flex min-h-14 flex-wrap items-center justify-between gap-x-3.5 gap-y-2 border-b border-border-divider py-2 " +
    "last:border-b-0",
  rowText: "min-w-0 flex-1 basis-56 text-body",
  rowSub: "mt-0.5 block text-caption text-text-secondary",
  rowEnd: "flex flex-wrap items-center gap-2",

  /* ---------- Riwayat masuk ---------- */
  list: "m-0 flex list-none flex-col p-0 md:hidden",
  listItem: "flex flex-col gap-0.5 border-b border-border-divider px-2 py-2.5 last:border-b-0",
  listTop: "flex items-center justify-between gap-2 text-body",
  listSub: "text-caption text-text-secondary",
  resultPlain: "text-text-strong",
  resultMuted: "text-text-secondary",
  empty: "px-2 pt-1 pb-3 text-body text-text-secondary",

  /* ---------- States ("Keadaan layar") ---------- */
  /** Old rows while their reload failed: dimmed, like old numbers on Beranda. */
  stale: "opacity-55 transition-opacity",

  /* ---------- Sheet: from the bottom on phones, a right panel from 768 px ---------- */
  sheetHead: "shrink-0 px-5 pt-5 pb-3",
  sheetBody: "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-1",
  sheetFoot: "flex shrink-0 flex-wrap gap-2 border-t border-border-divider px-5 pt-3 pb-5 [&>*]:flex-1",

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
  qrText: "flex min-w-32 flex-1 flex-col gap-1.5",
  secret: "font-mono text-small tracking-wide break-all text-text-primary",
  codes:
    "m-0 grid list-none grid-cols-2 gap-x-3 gap-y-2 rounded-2xl border border-border-panel bg-bg-panel p-3.5 " +
    "font-mono text-body tabular-nums",
  codeActions: "flex flex-wrap gap-2",
  check: "flex min-h-11 cursor-pointer items-center gap-3 text-body",
} as const;

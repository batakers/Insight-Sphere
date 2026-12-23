/**
 * Pengaturan class tokens (Ritma)
 * ===============================
 * Tab dan kartu halaman Pengaturan. Judul dan tombolnya memakai token `PROFIL`.
 */

export const PENGATURAN = {
  /** Grey pill, the chosen tab is white. Full row on phones, where it scrolls inside itself. */
  tabs: "flex w-full overflow-x-auto rounded-full bg-bg-muted p-1 no-scrollbar md:w-auto md:self-start",
  tab:
    "pressable flex min-h-11 flex-[1_0_auto] items-center justify-center rounded-full border border-transparent px-3 " +
    "text-body whitespace-nowrap text-text-strong md:flex-none md:px-4 " +
    "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
  tabActive: "border-border-control bg-bg-panel font-medium text-text-primary",
  /** Card without padding: each panel brings its own. */
  card: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel",

  /** Toko & struk: the form, and from 1024 px the receipt beside it. */
  split: "grid grid-cols-1 items-start gap-6 p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_auto]",
  preview: "m-0 flex flex-col items-center gap-3 rounded-3xl bg-bg-muted p-4 lg:sticky lg:top-2",
  toggle:
    "flex min-h-13 cursor-pointer items-center gap-4 border-b border-border-divider py-2 text-body last:border-b-0",
  toggleHelp: "mt-0.5 block text-caption text-text-secondary",
  checkbox:
    "size-5 shrink-0 cursor-pointer accent-action-ink outline-none focus-visible:outline-2 " +
    "focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
  message: "flex flex-col items-start gap-3 p-4 text-body text-text-secondary md:p-6",
  retry:
    "pressable flex min-h-11 items-center rounded-full border border-border-control bg-bg-panel px-4 text-body " +
    "font-medium text-text-primary hover:bg-bg-muted",
  /** Pesan yang diterima pelanggan. */
  example: "m-0 rounded-2xl bg-bg-muted px-4 py-3 text-body text-text-primary",
  fixedRow: "flex min-h-11 items-center justify-between gap-4 border-b border-border-divider text-body last:border-b-0",
} as const;

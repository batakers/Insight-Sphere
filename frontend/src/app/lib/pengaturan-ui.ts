/**
 * Pengaturan class tokens (Ritma)
 * ===============================
 * Tab dan kartu halaman Pengaturan. Judul dan tombolnya memakai token `PROFIL`.
 */

export const PENGATURAN = {
  /** Grey pill, the chosen tab is white. Full row on phones. */
  tabs: "flex w-full rounded-full bg-bg-muted p-1 md:w-auto md:self-start",
  tab:
    "pressable flex min-h-11 flex-1 items-center justify-center rounded-full border border-transparent px-3 " +
    "text-body whitespace-nowrap text-text-strong md:flex-none md:px-4 " +
    "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
  tabActive: "border-border-control bg-bg-panel font-medium text-text-primary",
  /** Card without padding: each panel brings its own. */
  card: "min-w-0 rounded-3xl border border-border-panel bg-bg-panel",
} as const;

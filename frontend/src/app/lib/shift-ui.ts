/**
 * Token dialog Buka dan Tutup shift (Ritma, papan "BukaShift" dan "TutupShift").
 * Kerangkanya sama dengan dialog diskon di Kasir: satu layar penuh di HP, kartu
 * 480 px dari 768 px. Di sini hanya yang ditambah shift: kolom uang besar,
 * hitungan per pecahan, dan kotak selisih.
 */
import { KASIR } from "./kasir-ui";

export const SHIFT_DIALOG = {
  ...KASIR.discount,

  greeting: "flex min-w-0 items-center gap-3",
  avatar:
    "flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-lime text-title font-medium text-on-lime",
  hello: "m-0 text-small text-text-secondary",
  step: "m-0 text-small text-text-secondary",

  /** Kotak keterangan bergaris: Cabang dan Mulai. */
  facts: "m-0 flex flex-col gap-1.5 rounded-2xl border border-border-panel px-4 py-3 text-body",
  factRow: "flex items-center justify-between gap-3",
  factLabel: "text-text-secondary",
  factValue: "m-0 min-w-0 text-right tabular-nums",
  selectField: "relative flex min-w-0 items-center",
  select:
    "h-11 max-w-full min-w-0 appearance-none truncate rounded-xl border border-border-input bg-bg-field pr-9 pl-3 " +
    "text-base text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-2 " +
    "focus-visible:outline-focus-ring md:text-body",
  selectIcon: "pointer-events-none absolute right-3 size-4 text-text-secondary",

  /** "Kas awal di laci": angka besar di kolom isian. */
  amountField:
    "flex items-baseline gap-1.5 rounded-xl border border-border-input bg-bg-field px-4 py-2.5 " +
    "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring",
  amountPrefix: "text-title text-text-secondary",
  amountInput:
    "w-full min-w-0 border-0 bg-transparent p-0 font-display text-display-lg font-extrabold tabular-nums " +
    "text-text-primary outline-none placeholder:text-text-secondary",
  outlineChip: "border border-border-control bg-transparent text-text-primary hover:bg-bg-muted",
  amountChips: "mt-2.5 flex flex-wrap gap-1.5",

  /** Satu pecahan per baris: nilainya, jumlah lembar, dan hasilnya. */
  countRow:
    "grid grid-cols-[minmax(0,6.5rem)_5.5rem_minmax(0,1fr)] items-center gap-2.5 border-b border-border-divider py-1 " +
    "text-body tabular-nums last:border-b-0",
  countInput:
    "h-11 w-full min-w-0 rounded-xl border border-border-input bg-bg-field px-2 text-center text-base " +
    "text-text-primary tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-2 " +
    "focus-visible:outline-focus-ring",
  countInputCoins: "col-span-2 text-right",
  countSubtotal: "text-right whitespace-nowrap",
  countSubtotalEmpty: "text-text-secondary",
  total: "flex items-baseline justify-between gap-3 rounded-2xl border border-border-panel px-4 py-3",
  totalLabel: "text-body font-medium",
  totalValue: "font-display text-display-md font-extrabold whitespace-nowrap tabular-nums",
  hint: "m-0 flex items-center gap-1.5 text-small text-text-secondary",

  /** Kotak selisih: merah kalau kurang atau lebih, lime kalau pas. */
  result: "flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5",
  resultBad: "bg-danger-bg text-danger-text",
  resultGood: "bg-brand-lime text-on-lime",
  resultLabel: "block text-small font-medium",
  resultValue: "block font-display text-display-lg leading-tight font-extrabold tabular-nums",

  lines: "m-0 flex flex-col text-body",
  line: "flex items-baseline justify-between gap-3 border-b border-border-divider py-2 last:border-b-0",
  lineLabel: "text-text-secondary",
  lineValue: "m-0 whitespace-nowrap tabular-nums",
  lineStrong: "font-medium text-text-primary",
  aside: "m-0 text-small text-text-secondary tabular-nums",

  noteLabel: "mb-1.5 block text-small font-medium",
  required: "text-danger-text",
  note:
    "block w-full min-w-0 resize-none rounded-xl border border-border-input bg-bg-field px-3 py-2.5 text-base " +
    "text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-2 " +
    "focus-visible:outline-focus-ring aria-invalid:border-danger-text md:text-body",

  done: "m-0 rounded-2xl bg-brand-lime px-3.5 py-3 text-small text-on-lime",
  /** Satu tombol selebar dialog, lalu pilihan teks di bawahnya. */
  footStack: "flex shrink-0 flex-col gap-1.5 pt-4 pb-4 md:pb-6",
  footHalves: "grid shrink-0 grid-cols-2 gap-2.5 pt-4 pb-4 md:pb-6",
  textButton:
    "pressable flex min-h-11 items-center justify-center rounded-full px-4 text-small text-text-strong " +
    "hover:text-text-primary",
} as const;

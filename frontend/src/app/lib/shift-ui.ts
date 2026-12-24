/**
 * Token dialog Buka dan Tutup shift (Ritma, papan "BukaShift" dan "TutupShift").
 * Kerangkanya sama dengan dialog diskon di Kasir: satu layar penuh di HP, kartu
 * 480 px dari 768 px. Di sini hanya yang ditambah shift: kolom uang besar,
 * hitungan per pecahan, dan kotak selisih.
 */
import { KASIR } from "./kasir-ui";

export const SHIFT_DIALOG = {
  ...KASIR.discount,

  avatar:
    "flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-lime text-title font-medium text-on-lime",

  /** Kotak keterangan bergaris: Cabang dan Mulai. */
  facts: "m-0 flex flex-col gap-1.5 rounded-2xl border border-border-panel px-4 py-3 text-body",
  factRow: "flex items-center justify-between gap-3",
  factLabel: "text-text-secondary",
  factValue: "m-0 min-w-0 text-right tabular-nums",

  /** "Kas awal di laci": angka besar di kolom isian. */
  amountField: "h-auto items-baseline gap-1.5 px-4 py-2.5",
  amountChips: "mt-2.5 flex flex-wrap gap-1.5",

  /** Satu pecahan per baris: nilainya, jumlah lembar, dan hasilnya. */
  countRow:
    "grid grid-cols-[minmax(0,6.5rem)_5.5rem_minmax(0,1fr)] items-center gap-2.5 border-b border-border-divider py-1 " +
    "text-body tabular-nums last:border-b-0",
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

  done: "m-0 rounded-2xl bg-brand-lime px-3.5 py-3 text-small text-on-lime",
} as const;

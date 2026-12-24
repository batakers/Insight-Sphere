/**
 * Ritma Kasir Tokens (R4)
 * =======================
 * Kelas Tailwind untuk Kasir layar penuh dan sukses bayar, mengikuti papan
 * "Kasir" dan "Sukses bayar" di canvas (SPEC 4.11, Tahap 1R). Semua warna
 * memakai token Ritma (`bg-bg-panel`, `text-text-secondary`, ...), jadi ikut
 * berganti di mode gelap tanpa `dark:`.
 *
 * Aturan papan yang dijaga di sini:
 *   - satu tombol besar arang per layar: Bayar (dan Cetak struk di dialog sukses);
 *   - aksi berulang di kartu memakai tombol bulat arang "+" 44 px;
 *   - target sentuh minimal 44 px, input 16 px di layar sentuh;
 *   - lime hanya sebagai isian di belakang teks gelap (chip dan pilihan).
 *
 * Usage:
 *   import { KASIR } from "@/app/lib/kasir-ui";
 */

import { SAFE_AREA } from "./layout";

/* -------------------------------------------------------------------------
 * Kerangka halaman dan kepala
 * -----------------------------------------------------------------------*/
const shell = {
  /** Seluruh layar Kasir (di dalam `<main>` layar penuh). */
  page: "flex h-full min-h-0 flex-col bg-bg-page text-text-primary",
  /** Kepala: kembali, simbol, judul dan cabang. */
  header:
    "flex shrink-0 items-center gap-3 border-b border-border-divider bg-bg-page " +
    "px-4 py-2.5 md:px-6 md:py-3",
  /** Simbol "ri" di kepala. */
  symbol: "size-9 shrink-0",
  title: "font-display text-display-md font-extrabold leading-none",
  subtitle: "mt-0.5 truncate text-small text-text-secondary",
  /** Kanan kepala: status sambungan dan shift yang sedang berjalan. */
  headerEnd: "ml-auto flex shrink-0 items-center gap-2",
  /** Chip shift; ditekan untuk menutup shift. */
  shiftChip: "gap-1.5 px-3.5 font-normal tabular-nums",
  shiftChipPending: "border-transparent bg-warning-bg text-warning-text not-disabled:hover:bg-warning-bg",
  shiftDot: "size-2 shrink-0 rounded-full bg-brand-lime ring-2 ring-action-ink",

  /** Isi: katalog dan (dari 1024 px) panel pesanan di kanan. */
  body: "flex min-h-0 flex-1",
  /** Katalog bisa digulir; di HP ada ruang untuk bar pesanan di bawah. */
  catalog:
    "flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain " +
    "px-4 pt-4 pb-32 md:px-6 md:pt-5 lg:pb-6",
  /** Panel pesanan desktop: 400 px dengan satu garis kiri. */
  aside: "hidden w-100 shrink-0 flex-col border-l border-border-panel bg-bg-panel lg:flex xl:w-105",
} as const;

/* -------------------------------------------------------------------------
 * Cari, scan, dan kategori
 * -----------------------------------------------------------------------*/
const search = {
  /** Kolom cari dan, di HP dan tablet, tombol kamera di sebelahnya. */
  row: "flex shrink-0 items-center gap-2",
  chips: "-mx-4 flex shrink-0 gap-2 overflow-x-auto px-4 no-scrollbar md:mx-0 md:flex-wrap md:px-0",
} as const;

/* -------------------------------------------------------------------------
 * Kisi dan kartu produk
 * -----------------------------------------------------------------------*/
const card = {
  grid: "grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11.25rem,1fr))]",
  base: "flex min-h-38 flex-col gap-2 rounded-2xl bg-bg-panel p-3 md:p-3.5",
  /** Garis tipis; barang di keranjang bergaris arang 2 px (RING.selected). */
  ring: "ring-1 ring-inset ring-border-panel",
  ringSelected: "ring-2 ring-inset ring-action-ink",
  /** Tempat foto 4:3. */
  photo:
    "relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-bg-muted " +
    "text-text-secondary",
  photoImage: "size-full object-cover",
  /** Tag di pojok kiri atas foto. */
  tag: "absolute top-2 left-2 text-micro",
  /** Di pojok kanan foto, supaya tidak menutup "Sisa 3"; layanan tanpa foto memakainya di atas harga. */
  tagPromo: "right-2 left-auto",
  priceBefore: "ml-1.5 whitespace-nowrap text-small font-normal text-text-secondary",
  name: "line-clamp-2 text-body leading-snug font-medium",
  nameMuted: "text-text-secondary",
  stock: "text-small text-text-secondary tabular-nums",
  price: "text-body-lg font-medium tabular-nums",
  priceMuted: "text-text-secondary",
  /** Baris harga + tombol "+". */
  footer: "mt-auto flex items-center justify-between gap-2",
  /** Tombol bulat arang 44 px. */
  add:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-action-ink text-on-ink " +
    "hover:opacity-90",
  /** "+" mati (stok habis atau sudah semua di keranjang). */
  addDisabled: "flex size-11 shrink-0 cursor-not-allowed items-center justify-center rounded-full bg-bg-readonly text-text-display",
  /** Baris − / + di bawah harga, untuk barang yang sudah di keranjang. */
  stepper: "flex items-center justify-between rounded-full bg-bg-muted",
  stepMinus:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full border border-border-control " +
    "bg-bg-panel text-text-primary hover:bg-bg-field disabled:cursor-not-allowed disabled:opacity-40",
  stepQty: "min-w-8 text-center text-body-lg font-medium tabular-nums",

  /** Kerangka abu seukuran kartu saat memuat. */
  skeleton: "flex min-h-38 flex-col gap-2 rounded-2xl p-3 ring-1 ring-inset ring-border-panel",
} as const;

/* -------------------------------------------------------------------------
 * Panel pesanan
 * -----------------------------------------------------------------------*/
const queue = {
  box: "flex shrink-0 flex-col gap-2.5 rounded-2xl bg-bg-muted p-3",
  head: "flex items-center justify-between gap-2 text-small font-medium",
  fields: "grid grid-cols-2 gap-2",
  /** Satu baris yang digeser, di atas katalog. */
  strip: "-mx-4 my-0 flex shrink-0 list-none gap-2 overflow-x-auto px-4 no-scrollbar md:mx-0 md:px-0",
  stripItem:
    "pressable flex min-h-11 items-center gap-2 rounded-full bg-bg-panel px-3.5 text-small ring-1 ring-inset " +
    "ring-border-panel outline-none focus-visible:outline-2 focus-visible:outline-focus-ring",
  stripLate: "bg-danger-bg text-danger-text ring-danger-text",
  stripJob: "max-w-40 truncate",
  stripState: "text-caption opacity-80",
} as const;

const order = {
  panel: "flex flex-col gap-3.5",
  /** Di kolom kanan desktop: setinggi layar, dengan bagian bayar selalu di bawah. */
  panelAside: "h-full min-h-0 px-5 pt-5 pb-5 xl:px-5.5",
  /** Di lembar bawah HP: seluruh panel menggulir bersama; sisi sudah diberi jarak oleh lembarnya. */
  panelSheet: "pb-4",
  /** Isi pesanan. Di layar pendek (tablet mendatar) bagian ini yang menggulir. */
  bodyAside: "-mx-1 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain px-1",
  /** Total, cara bayar, uang diterima, dan Bayar: di kolom kanan tidak ikut menggulir. */
  footAside: "flex shrink-0 flex-col gap-3.5 border-t border-border-divider pt-3",
  head: "flex items-center justify-between gap-2",
  title: "flex items-center gap-2.5 font-display text-display-md font-extrabold",
  /** Penanda kotak kecil lime di judul kartu (SPEC 4.11). */
  marker: "size-3 shrink-0 rounded-sm bg-brand-lime",
  count: "text-small text-text-secondary tabular-nums",
  held: "flex flex-col gap-1.5 rounded-2xl bg-bg-muted p-2",
  heldRow: "flex items-center gap-1 pl-2 text-small",
  heldText: "min-w-0 flex-1 truncate tabular-nums",
  heldHint: "px-2 pb-1 text-caption text-text-secondary",
  list: "-mx-1 flex flex-col px-1",
  /** Di kolom kanan daftarnya mengisi sisa tinggi dan menggulir, tapi tidak lebih pendek dari dua barang. */
  listAside: "min-h-48 flex-1 overflow-y-auto",
  /** Satu atau dua barang selalu tampil utuh. */
  listShort: "shrink-0 grow",
  line:
    "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-border-divider py-2.5 " +
    "last:border-b-0",
  lineName: "text-body font-medium leading-snug",
  lineMeta: "text-small text-text-secondary tabular-nums",
  /** "Stok tinggal N, ditahan M" setelah pesanan ditahan dipulihkan. */
  lineNote: "block text-caption text-warning-text",
  lineTotal: "text-body font-medium tabular-nums text-right",
  /** Harga sebelum promo, dicoret di depan harga promonya. */
  lineBefore: "mr-1.5 font-normal text-text-secondary",
  /** "Ditunggu" di baris layanan; ditekan untuk mengubahnya. */
  waitChip:
    "mt-1 min-h-9 w-fit bg-transparent px-3 text-caption ring-1 ring-inset ring-border-control " +
    "data-[state=on]:bg-bg-muted data-[state=on]:text-text-primary data-[state=on]:ring-transparent",
  /** − qty + di baris pesanan. */
  lineStepper: "flex items-center gap-1 justify-self-end",
  lineQty: "min-w-7 text-center text-body font-medium tabular-nums",
  emptyText: "flex flex-1 items-center justify-center px-4 py-8 text-center text-body text-text-secondary",

  totals: "flex flex-col gap-1.5 border-t border-border-divider pt-3",
  /** Baris Subtotal dan Diskon di atas Total. */
  sumRow: "flex flex-wrap items-center justify-between gap-x-3 text-body text-text-strong",
  sumValue: "tabular-nums",
  discountMeta: "block text-small text-text-secondary",
  /** "Minta diskon" di kanan baris Diskon; turun ke bawah angkanya setelah disetujui. */
  discountActions: "flex items-center gap-1",
  discountActionsApplied: "-ml-3 w-full",
  /** Diskon di bawah barangnya. */
  lineDiscount: "block text-small text-text-strong",
  totalRow: "flex items-baseline justify-between gap-3",
  totalLabel: "text-body font-medium",
  /** Angka total: Bricolage 36 px. */
  totalValue: "font-display text-display-lg font-extrabold tabular-nums",

  cashRow: "flex items-end gap-3",
  label: "flex min-w-0 flex-1 flex-col gap-1 text-caption text-text-secondary",
  change: "flex shrink-0 flex-col items-end gap-1 pb-1.5",
  changeLabel: "text-caption text-text-secondary",
  changeValue: "text-title font-medium tabular-nums",
  changeShort: "text-danger-text",
  quick: "flex flex-wrap gap-1.5",
  qrisNote: "rounded-2xl bg-bg-muted px-3.5 py-3 text-small text-text-strong",

  /** Satu pesan gagal bayar, tepat di atas tombol Bayar. */
  error: "flex flex-col gap-0.5 rounded-2xl bg-danger-bg px-3.5 py-3 text-small text-danger-text",

  /** Tombol utama arang: "Bayar Rp …" dengan F2. */
  pay: "min-h-14 w-full disabled:bg-bg-readonly disabled:text-text-display disabled:opacity-100",
  payKbd: "hidden border border-current bg-transparent px-1.5 py-0 text-current opacity-70 md:inline",

  skeleton: "flex h-full flex-col gap-3.5 px-5 pt-5 pb-5",
} as const;

/* -------------------------------------------------------------------------
 * HP dan tablet: bar pesanan di bawah dan lembar pesanan
 * -----------------------------------------------------------------------*/
const mobile = {
  /** Bar tetap di bawah dengan jarak aman layar berponi. */
  bar:
    "fixed inset-x-0 bottom-0 border-t border-border-panel bg-bg-panel lg:hidden " +
    "pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] " +
    SAFE_AREA.x,
  barRow: "mx-auto flex w-full max-w-3xl items-center justify-between gap-3",
  barLabel: "text-caption text-text-secondary",
  barTotal: "font-display text-display-md font-extrabold tabular-nums",
  barButton: "min-w-32 disabled:bg-bg-readonly disabled:text-text-display disabled:opacity-100",

  /** Baris atas lembar: pegangan di tengah dan tombol tutup di kanan. */
  sheetTop: "relative flex h-12 shrink-0 items-center justify-center",
  sheetHandle: "h-1 w-10 rounded-full bg-border-control",
  sheetBody: "mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain",
} as const;

/* -------------------------------------------------------------------------
 * Sukses bayar
 * -----------------------------------------------------------------------*/
const success = {
  layout: "flex w-full max-w-120 flex-col items-center gap-6 md:max-w-none md:w-auto md:flex-row md:items-center md:gap-10",
  card:
    "flex w-full max-w-120 flex-col gap-4.5 rounded-4xl bg-bg-panel px-5 py-6 text-text-primary shadow-e3 md:px-6 md:py-7",
  head: "flex items-center gap-3.5",
  check: "flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-lime text-on-lime",
  title: "font-display text-display-md font-extrabold leading-tight",
  saved: "mt-1 text-small text-text-secondary tabular-nums",
  code: "font-mono text-mono",
  box: "flex flex-col gap-2.5 rounded-3xl bg-bg-nested px-4.5 py-4 ring-1 ring-inset ring-border-panel",
  headline: "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1",
  headlineLabel: "text-body font-medium",
  /** Angka terbesar: kembalian (Bricolage 40 px). */
  headlineValue: "font-display text-display-xl font-extrabold tabular-nums",
  headlineDanger: "text-danger-text",
  hint: "text-small text-danger-text",
  row: "flex justify-between gap-3 text-body",
  rowFirst: "border-t border-border-divider pt-2.5",
  rowLabel: "text-text-secondary",
  rowValue: "tabular-nums",
  queue: "flex items-center gap-3.5 rounded-2xl bg-bg-muted px-4 py-3 text-body text-text-strong",
  share: "flex items-center gap-4 rounded-2xl border border-border-panel p-3.5",
  qr: "size-29 shrink-0 rounded-lg",
  queueCode: "font-display text-display-md font-extrabold text-text-primary tabular-nums",
  actions: "grid grid-cols-1 gap-2.5 sm:grid-cols-2",
  next:
    "pressable flex min-h-13 items-center justify-center gap-2 rounded-full border border-border-control bg-bg-panel px-5 " +
    "text-body-lg text-text-primary hover:bg-bg-muted",

  /** Pratinjau struk 58 mm (219 px) di kartunya sendiri; kertasnya selalu putih (pos-receipt). */
  figure: "m-0 flex flex-col items-center gap-2.5 rounded-3xl bg-bg-panel p-4 shadow-e3",
  paper: "block w-[58mm] rounded-sm border border-border-panel",
  caption: "text-caption text-text-strong",
} as const;

/* -------------------------------------------------------------------------
 * Minta diskon (papan "MintaDiskon")
 * -----------------------------------------------------------------------*/
const discount = {
  overlay:
    "fixed inset-0 bg-bg-page md:bg-on-lime/50 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
  /** HP: satu layar penuh, supaya kolom PIN tidak terjepit keyboard. Dari 768 px: kartu 480 px di tengah. */
  dialog:
    "fixed inset-0 flex flex-col bg-bg-panel text-text-primary outline-none " +
    "pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] " +
    SAFE_AREA.x +
    " md:m-auto md:h-fit md:max-h-[calc(100dvh-2rem)] md:w-120 md:rounded-4xl md:px-6 md:shadow-e3 " +
    "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 " +
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-120",
  head: "flex shrink-0 items-start justify-between gap-3 pt-3 pb-3 md:pt-6",
  title: "font-display text-display-md font-extrabold leading-tight",
  meta: "mt-1 text-small text-text-secondary tabular-nums",
  close:
    "pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted text-action-ink hover:opacity-90",
  /** Jarak tepi 4 px supaya cincin fokus tidak terpotong saat digulir. */
  body: "-mx-1 flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto overscroll-contain px-1 py-1",
  label: "mb-1.5 block text-caption text-text-strong",
  percentRow: "flex flex-wrap items-center gap-2.5",
  percentLarge: "h-16 w-32 gap-1 font-display text-display-md font-extrabold",
  quick: "flex flex-wrap gap-1.5",
  items: "flex flex-col",
  item: "flex items-center justify-between gap-3 border-b border-border-divider py-2 last:border-b-0",
  total: "font-display text-display-md font-extrabold tabular-nums",
  approver: "flex flex-col gap-3.5 border-t border-border-divider pt-4",
  approverTitle: "flex items-center gap-2 text-body font-medium",
  error: "mt-3 shrink-0",
  foot: "grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-2.5 pt-4 pb-4 md:pb-6",
  submit:
    "pressable flex min-h-13 items-center justify-center gap-2 rounded-full bg-action-ink px-5 " +
    "text-body-lg font-medium text-on-ink hover:opacity-90 " +
    "disabled:cursor-not-allowed disabled:bg-bg-readonly disabled:text-text-display",
} as const;

/* -------------------------------------------------------------------------
 * Scan lewat kamera HP (memakai kerangka dialog `discount`)
 * -----------------------------------------------------------------------*/
const camera = {
  /** Gambar kamera mengisi layar di HP; di layar lebar kotak 4:3. Latarnya arang di kedua mode. */
  view:
    "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-3xl bg-on-lime " +
    "md:aspect-[4/3] md:flex-none",
  video: "absolute inset-0 size-full object-cover",
  frame: "relative aspect-[5/3] w-4/5 rounded-2xl border-2 border-brand-lime",
  message: "relative m-0 max-w-72 px-4 text-center text-body text-white",
  result: "flex min-h-18 shrink-0 flex-col justify-center py-2",
  answer: "m-0 rounded-2xl px-4 py-3 text-small",
  hint: "m-0 text-center text-small text-text-secondary",
} as const;

export const KASIR = {
  shell,
  search,
  card,
  order,
  queue,
  mobile,
  success,
  discount,
  camera,
} as const;

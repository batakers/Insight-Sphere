/**
 * Buka shift, hitung laci, dan kas kecil (SPEC 4.3)
 * =================================================
 * Aturan murni untuk dialog shift di Kasir dan halaman Shift & kas: isian
 * uang, hitungan per pecahan, rincian saldo, dan arti jawaban server.
 *
 * Tanpa import nilai (hanya tipe), jadi `node --test` bisa memuatnya. Diuji di
 * `tests/ui/shift-cash.test.mjs`.
 */
import type { CashSessionResponse, PettyCashRequest } from "./finance-client";

/** Pecahan uang kertas di papan "TutupShift", dari yang terbesar. */
export const DENOMINATIONS = [100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000] as const;

/** Kas awal yang paling sering dipakai (papan "BukaShift"). */
export const OPENING_QUICK = [200_000, 300_000, 500_000] as const;

export const SHIFT_LIMITS = {
  /** Sama dengan `MAX_RUPIAH` di server: di atas ini pasti salah ketik. */
  maxRupiah: 1_000_000_000,
  maxNote: 500,
  maxDescription: 200,
  /** 9.999 lembar. Barcode (8 sampai 13 angka) yang ter-scan ke kolom ini ditolak. */
  maxSheetDigits: 4,
} as const;

/* -------------------------------------------------------------------------
 * Isian uang
 * -----------------------------------------------------------------------*/

function digitsOf(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

/** Isi kolom rupiah setelah satu ketikan. Angka di atas batas server diabaikan. */
export function nextRupiah(previous: string, raw: string): string {
  const digits = digitsOf(raw);
  return Number(digits) > SHIFT_LIMITS.maxRupiah ? previous : digits;
}

/** null selama kolomnya kosong: kosong bukan nol. */
export function parseRupiah(digits: string): number | null {
  return digits === "" ? null : Number(digits);
}

/** Isi kolom jumlah lembar setelah satu ketikan. */
export function nextSheets(previous: string, raw: string): string {
  const digits = digitsOf(raw);
  return digits.length > SHIFT_LIMITS.maxSheetDigits ? previous : digits;
}

export interface CashCount {
  /** Jumlah lembar per pecahan, seperti diketik. */
  sheets: Partial<Record<number, string>>;
  /** Total uang koin, dalam rupiah. */
  coins: string;
}

export const EMPTY_COUNT: CashCount = { sheets: {}, coins: "" };

/** Uang yang dihitung, atau null kalau belum ada satu kolom pun yang diisi. */
export function countTotal(count: CashCount): number | null {
  const coins = parseRupiah(count.coins);
  const typed = DENOMINATIONS.filter((value) => (count.sheets[value] ?? "") !== "");
  if (coins == null && typed.length === 0) return null;
  return typed.reduce((sum, value) => sum + value * Number(count.sheets[value]), coins ?? 0);
}

/* -------------------------------------------------------------------------
 * Hasil hitungan
 * -----------------------------------------------------------------------*/

type ShiftMoney = Pick<CashSessionResponse, "opening_balance" | "cash_sales" | "petty_income" | "petty_expense" | "cash_refunds">;

export type MoneyLineKey = "opening" | "cash_sales" | "petty_income" | "petty_expense" | "cash_refunds";

export interface MoneyLine {
  key: MoneyLineKey;
  amount: number;
}

/**
 * Dari mana saldo seharusnya datang; jumlah semua baris sama dengan saldo itu.
 * Pemasukan kas kecil dan refund hanya tampil kalau ada. Selama server belum memberi
 * rinciannya (hitung buta), hanya kas awal yang tampil.
 */
export function moneyLines(shift: ShiftMoney): MoneyLine[] {
  const lines: MoneyLine[] = [{ key: "opening", amount: Math.round(shift.opening_balance) }];
  if (shift.cash_sales != null) lines.push({ key: "cash_sales", amount: Math.round(shift.cash_sales) });
  if (shift.petty_income) lines.push({ key: "petty_income", amount: Math.round(shift.petty_income) });
  if (shift.petty_expense != null) lines.push({ key: "petty_expense", amount: -Math.round(shift.petty_expense) || 0 });
  if (shift.cash_refunds) lines.push({ key: "cash_refunds", amount: -Math.round(shift.cash_refunds) });
  return lines;
}

/** Catatan wajib kalau ada yang harus dijelaskan (`difference_to_explain`), dibulatkan ke rupiah. */
export function needsNote(difference: number | null): boolean {
  return difference != null && Math.round(difference) !== 0;
}

/** Hitungan yang masih berlaku dilanjutkan; penjualan baru membuat server menghapusnya. */
export function resumeStep(shift: Pick<CashSessionResponse, "counted_at">): "count" | "result" {
  return shift.counted_at == null ? "count" : "result";
}

/* -------------------------------------------------------------------------
 * Jawaban server
 * -----------------------------------------------------------------------*/

export type ShiftFailure =
  | "already_open"
  | "already_closed"
  | "count_again"
  | "note_required"
  | "branch"
  | "already_saved"
  | "not_found"
  | "forbidden"
  | "session"
  | "invalid_input"
  | "network"
  | "server";

const FAILURE_BY_CODE: Record<string, ShiftFailure> = {
  SHIFT_SUDAH_BUKA: "already_open",
  SHIFT_SUDAH_DITUTUP: "already_closed",
  UANG_BELUM_DIHITUNG: "count_again",
  CATATAN_WAJIB: "note_required",
  CABANG_TIDAK_BISA_DIPAKAI: "branch",
  CATATAN_SUDAH_DIPAKAI: "already_saved",
  SHIFT_TIDAK_DITEMUKAN: "not_found",
};

/** Status 0 berarti tidak pernah sampai ke server. */
export function classifyShiftError(status: number, body: unknown): ShiftFailure {
  const detail = (body as { detail?: unknown } | null | undefined)?.detail;
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : undefined;
  if (typeof code === "string" && Object.hasOwn(FAILURE_BY_CODE, code)) return FAILURE_BY_CODE[code];
  if (status === 0 || status === 502 || status === 503 || status === 504) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 422) return "invalid_input";
  return "server";
}

/* -------------------------------------------------------------------------
 * Kas kecil
 * -----------------------------------------------------------------------*/

export type PettyType = PettyCashRequest["type"];
export const PETTY_TYPES: readonly PettyType[] = ["expense", "income"];

export interface PettyForm {
  sessionId: string | null;
  type: PettyType;
  amount: string;
  description: string;
}

export function emptyPettyForm(sessionId: string | null): PettyForm {
  return { sessionId, type: "expense", amount: "", description: "" };
}

export function pettyErrors(form: PettyForm): Partial<Record<"sessionId" | "amount" | "description", true>> {
  return {
    ...(form.sessionId == null ? { sessionId: true as const } : {}),
    ...(parseRupiah(form.amount) ? {} : { amount: true as const }),
    ...(form.description.trim() === "" ? { description: true as const } : {}),
  };
}

/** Isi permintaan, atau null selama masih ada isian yang salah. */
export function pettyPayload(form: PettyForm, clientId: string): PettyCashRequest | null {
  const amount = parseRupiah(form.amount);
  if (form.sessionId == null || !amount || Object.keys(pettyErrors(form)).length > 0) return null;
  return {
    cash_session_id: form.sessionId,
    amount,
    description: form.description.trim(),
    type: form.type,
    client_id: clientId,
  };
}

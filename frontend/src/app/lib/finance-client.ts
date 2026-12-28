/**
 * Finance Client — helper bertipe untuk API shift dan kas (SPEC 4.3).
 *
 * Semua endpoint wajib login; token dipasang oleh proxy `/api/backend`. Kasir hanya
 * melihat dan mengubah shift miliknya, manajer stok shift cabangnya, admin dan
 * pemilik semua shift.
 *   POST /finance/cash-sessions/open         → buka shift
 *   GET  /finance/cash-sessions/current      → shift terbuka milik yang login, atau null
 *   GET  /finance/cash-sessions              → daftar shift
 *   PUT  /finance/cash-sessions/{id}/count   → simpan hitungan laci (langkah 1)
 *   PUT  /finance/cash-sessions/{id}/close   → tutup shift dengan hitungan itu (langkah 2)
 *   PUT  /finance/cash-sessions/{id}/check   → tandai sudah dicek (admin dan pemilik)
 *   GET, POST /finance/cash-sessions/petty-cash → kas kecil
 */
import { api, toQuery } from "@/app/lib/api";
import { collectOffsetPages, collectRecentPages, type RecentPages } from "@/app/lib/recent-pages";

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * Satu shift. Rincian uang dan saldo seharusnya null selama shift masih buka dan
 * belum dihitung, kecuali untuk admin dan pemilik (hitung buta).
 */
export interface CashSessionResponse {
  id: string;
  cashier_id: string;
  cashier_name: string | null;
  /** Branch of the shift (`branches.store_nbr`). */
  store_nbr: number;
  branch_name: string | null;
  start_time: string;      // ISO datetime
  end_time: string | null;
  opening_balance: number;
  cash_sales: number | null;
  petty_income: number | null;
  petty_expense: number | null;
  cash_refunds: number | null;
  /** Never in the drawer, so not part of the count. */
  qris_sales: number | null;
  expected_closing_balance: number | null;
  actual_closing_balance: number | null;
  difference: number | null;
  /** null again after a sale or petty cash: the count no longer holds. */
  counted_at: string | null;
  count_attempts: number;
  /** Largest and last difference counted before the balance was shown; a recount never changes them. */
  first_difference: number | null;
  last_blind_difference: number | null;
  /** The very first count of the shift: the money and its difference. Null for shifts before December 28, 2026. */
  first_counted_balance: number | null;
  first_counted_difference: number | null;
  /** What needs a note: `difference`, or the one a recount took away (SPEC 4.3). */
  difference_to_explain: number | null;
  /** The largest shortage and overage from before the balance was shown, when the last count no longer has them. */
  earlier_differences: number[];
  difference_note: string | null;
  status: "open" | "closed";
  checked_by_name: string | null;
  checked_at: string | null;
}

export interface CashSessionListResponse {
  items: CashSessionResponse[];
  total: number;
}

export interface PettyCashRequest {
  cash_session_id: string;
  amount: number;
  description: string;
  type: "expense" | "income";
  /** Made in the browser: the same record sent twice is stored once. */
  client_id: string;
}

export interface PettyCashResponse {
  id: string;
  cash_session_id: string;
  amount: number;
  description: string;
  type: "expense" | "income";
  created_at: string; // ISO datetime
  recorded_by_name: string | null;
  store_nbr: number;
  branch_name: string | null;
}

export interface PettyCashListResponse {
  items: PettyCashResponse[];
  total: number;
}

const SHIFTS = "/finance/cash-sessions";

// ─── Shift ───────────────────────────────────────────────────────────────────

/** Buka shift untuk user yang login; kasirnya diambil backend dari token. */
export const openShift = (storeNbr: number, openingBalance: number): Promise<CashSessionResponse> =>
  api<CashSessionResponse>(`${SHIFTS}/open`, {
    method: "POST",
    body: { store_nbr: storeNbr, opening_balance: openingBalance },
  });

/** Shift terbuka milik user yang login, atau null. */
export const fetchCurrentShift = (): Promise<CashSessionResponse | null> =>
  api<CashSessionResponse | null>(`${SHIFTS}/current`);

export const fetchCashSessions = (params?: {
  limit?: number;
  offset?: number;
  /** WIB day (YYYY-MM-DD): every shift that ran on it. */
  day?: string;
  status?: "open" | "closed";
  store_nbr?: number;
}): Promise<CashSessionListResponse> =>
  api<CashSessionListResponse>(SHIFTS, { query: toQuery(params ?? {}) });

/**
 * Sesi kas yang mulai sejak `sinceMs` (epoch ms), untuk Beranda (R6). API
 * mengurutkan dari `start_time` terbaru, jadi halaman berikutnya hanya diambil
 * selama sesi terakhir masih sesudah `sinceMs`, paling banyak `maxPages`
 * halaman. Kalau batas halaman tercapai sebelum jendela habis, `truncated`
 * bernilai true dan layar menandai data kas belum lengkap.
 */
export function fetchCashSessionsSince(
  sinceMs: number,
  { pageSize = 200, maxPages = 5 }: { pageSize?: number; maxPages?: number } = {},
): Promise<RecentPages<CashSessionResponse>> {
  return collectRecentPages(
    (offset, limit) => fetchCashSessions({ limit, offset }),
    (session) => Date.parse(session.start_time),
    sinceMs,
    { pageSize, maxPages },
  );
}

/** Semua shift yang berjalan di satu hari WIB, untuk Shift & kas. */
export function fetchShiftsOfDay(day: string): Promise<RecentPages<CashSessionResponse>> {
  return collectOffsetPages(
    async (offset, limit) => (await fetchCashSessions({ day, limit, offset })).items,
    { pageSize: 200, maxPages: 5 },
  );
}

/** Langkah 1: simpan uang yang dihitung. Jawabannya membawa saldo seharusnya dan selisih. */
export const countShift = (sessionId: string, counted: number): Promise<CashSessionResponse> =>
  api<CashSessionResponse>(`${SHIFTS}/${sessionId}/count`, {
    method: "PUT",
    body: { actual_closing_balance: counted },
  });

/** Langkah 2: tutup shift dengan hitungan terakhir. Catatan wajib kalau ada selisih. */
export const closeShift = (sessionId: string, note: string | null): Promise<CashSessionResponse> =>
  api<CashSessionResponse>(`${SHIFTS}/${sessionId}/close`, { method: "PUT", body: { note } });

export const fetchCashSession = (sessionId: string): Promise<CashSessionResponse> =>
  api<CashSessionResponse>(`${SHIFTS}/${sessionId}`);

/** Tandai shift yang sudah ditutup sebagai sudah dicek (admin dan pemilik). */
export const checkShift = (sessionId: string): Promise<CashSessionResponse> =>
  api<CashSessionResponse>(`${SHIFTS}/${sessionId}/check`, { method: "PUT" });

// ─── Kas kecil ───────────────────────────────────────────────────────────────

export const fetchPettyCash = (params: {
  day?: string;
  store_nbr?: number;
  cash_session_id?: string;
  limit?: number;
  offset?: number;
}): Promise<PettyCashListResponse> => api<PettyCashListResponse>(`${SHIFTS}/petty-cash`, { query: toQuery(params) });

/** Semua kas kecil di satu hari WIB, untuk Shift & kas. */
export function fetchPettyCashOfDay(day: string): Promise<RecentPages<PettyCashResponse>> {
  return collectOffsetPages(async (offset, limit) => (await fetchPettyCash({ day, limit, offset })).items, {
    pageSize: 500,
    maxPages: 4,
  });
}

export const recordPettyCash = (payload: PettyCashRequest): Promise<PettyCashResponse> =>
  api<PettyCashResponse>(`${SHIFTS}/petty-cash`, { method: "POST", body: payload });

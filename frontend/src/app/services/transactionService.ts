import { api, toQuery } from "../lib/api";
import {
  DiscountApprovalRequest,
  DiscountApprovalResponse,
  RefundRequest,
  RefundResponse,
  StoreTransactionCreate,
  TransactionCreate,
  TransactionDetail,
  TransactionHistoryPage,
  TransactionResponse,
} from "../types/pos";

export interface TransactionSummaryResponse {
  total_revenue: number;
  total_transactions: number;
  total_items: number;
  payment_methods: Array<{ method: string; count: number; total: number }>;
  series: Array<{ date: string; revenue: number; transactions: number }>;
}

export const fetchTransactionSummary = (params: {
  date_from: string;
  date_to: string;
  store_nbr?: number;
  group_by?: "day" | "week" | "month";
}): Promise<TransactionSummaryResponse> =>
  api<TransactionSummaryResponse>("/transactions/summary", {
    query: toQuery(params),
  });

export interface TransactionHistoryQuery {
  /** WIB day; empty with `cash_session_id`: every day of that shift. */
  day?: string;
  cash_session_id?: string;
  tab: "all" | "cash" | "qris" | "discount" | "refund";
  query?: string;
  store_nbr?: number;
  cashier_id?: string;
  limit: number;
  offset: number;
}

/**
 * Transaction Service — Menangani pengiriman data transaksi Kasir ke Backend.
 * 
 * Sesuai [HARDENED] plan:
 * 1. Mendukung Idempotency via client_txn_id.
 * 2. Error 409 (stok tidak cukup / version conflict) diteruskan sebagai ApiError ke UI.
 */
export const transactionService = {
  /**
   * Mengirim satu transaksi tunggal ke backend.
   *
   * @throws {ApiError} Status 409 membawa `detail.code` STOK_TIDAK_CUKUP atau
   *   STOK_CONFLICT; 400 bisa membawa PRODUK_TIDAK_TERSEDIA. ApiError diteruskan
   *   utuh supaya `resolveCheckoutError` bisa membaca detail-nya.
   */
  async createTransaction(payload: TransactionCreate | StoreTransactionCreate): Promise<TransactionResponse> {
    return await api<TransactionResponse>("/transactions/", {
      method: "POST",
      body: payload,
    });
  },

  /**
   * Minta persetujuan diskon dengan username dan PIN atasan. Kodenya berlaku
   * 5 menit, sekali pakai, dan hanya untuk isi keranjang yang dikirim.
   *
   * @throws {ApiError} Dibaca `classifyApprovalError`.
   */
  async requestDiscountApproval(payload: DiscountApprovalRequest): Promise<DiscountApprovalResponse> {
    return await api<DiscountApprovalResponse>("/transactions/discount-approvals", {
      method: "POST",
      body: payload,
    });
  },

  /**
   * Sinkronisasi tumpukan transaksi offline (Batch Sync).
   * Digunakan oleh fitur PWA offline-first di Phase selanjutnya.
   */
  async syncBatch(transactions: Array<TransactionCreate | StoreTransactionCreate>): Promise<TransactionResponse[]> {
    return await api<TransactionResponse[]>("/transactions/batch", {
      method: "POST",
      body: { transactions },
    });
  },

  /** Satu halaman riwayat. Kasir hanya menerima penjualannya sendiri. */
  async fetchHistory(params: TransactionHistoryQuery): Promise<TransactionHistoryPage> {
    return await api<TransactionHistoryPage>("/transactions/history", { query: toQuery({ ...params }) });
  },

  /** Satu transaksi beserta barangnya. */
  async fetchDetail(id: string): Promise<TransactionDetail> {
    return await api<TransactionDetail>(`/transactions/${id}`);
  },

  /** Penjualan dengan nomor struk lengkap, juga milik kasir lain di cabang yang sama (untuk refund). */
  async fetchByNumber(number: string): Promise<TransactionDetail> {
    return await api<TransactionDetail>(`/transactions/by-number/${number}`);
  },

  /** @throws {ApiError} Dibaca `classifyRefundError`. */
  async createRefund(id: string, payload: RefundRequest): Promise<RefundResponse> {
    return await api<RefundResponse>(`/transactions/${id}/refunds`, { method: "POST", body: payload });
  },
};

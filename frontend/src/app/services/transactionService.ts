import { api, toQuery } from "../lib/api";
import {
  DiscountApprovalRequest,
  DiscountApprovalResponse,
  StoreTransactionCreate,
  TransactionCreate,
  TransactionListItem,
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

  /**
   * Mengambil semua transaksi (admin / owner).
   * GET /transactions/?skip=&limit=&date_from=&date_to=&cashier_id=
   */
  async fetchTransactions(params?: {
    skip?: number;
    limit?: number;
    date_from?: string;
    date_to?: string;
    cashier_id?: string;
  }): Promise<TransactionListItem[]> {
    return await api<TransactionListItem[]>("/transactions/", {
      query: toQuery(params ?? {}),
    });
  },

  /**
   * Mengambil transaksi milik kasir yang sedang login.
   * GET /transactions/mine?skip=&limit=&date_from=&date_to=
   */
  async fetchMyTransactions(params?: {
    skip?: number;
    limit?: number;
    date_from?: string;
    date_to?: string;
  }): Promise<TransactionListItem[]> {
    return await api<TransactionListItem[]>("/transactions/mine", {
      query: toQuery(params ?? {}),
    });
  },
};

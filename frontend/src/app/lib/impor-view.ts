/**
 * Impor barang rules (SPEC 4.6, Tahap 3)
 * ======================================
 * The server reads and checks the workbook; these pure functions refuse files
 * that can never work, count the results, and turn a refusal into a reason.
 * Tested in `tests/ui/impor.test.mjs`.
 *
 * No value imports (types only), so `node --test` can load this file.
 */
import type { ImportedRow, ImportRowStatus } from "./inventory-client";

/** Same limits as the server (`product_import.py`). */
export const IMPOR_RULES = { maxBytes: 4 * 1024 * 1024, maxRows: 5_000 } as const;

/** Order of the tabs: what to check first comes first. */
export const IMPORT_TABS: readonly ImportRowStatus[] = ["new", "exists", "error"];

export type ImportCounts = Record<ImportRowStatus, number>;

export function importCounts(rows: readonly ImportedRow[]): ImportCounts {
  const counts: ImportCounts = { new: 0, exists: 0, error: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

export function firstTab(counts: ImportCounts): ImportRowStatus {
  if (counts.error > 0) return "error";
  return counts.new > 0 ? "new" : "exists";
}

export type ImportFailureCode =
  | "not_xlsx"
  | "unreadable"
  | "empty"
  | "too_large"
  | "missing_columns"
  | "changed"
  | "too_many"
  | "busy"
  | "paused"
  | "session"
  | "forbidden"
  | "network"
  | "server";

export interface ImportFailure {
  code: ImportFailureCode;
  /** The titles that are missing, for `missing_columns`. */
  columns: string[];
}

export function fileProblem(file: { name: string; size: number }): "not_xlsx" | "too_large" | null {
  if (!file.name.toLowerCase().endsWith(".xlsx")) return "not_xlsx";
  return file.size > IMPOR_RULES.maxBytes ? "too_large" : null;
}

const CODES: Record<string, ImportFailureCode> = {
  BERKAS_TIDAK_TERBACA: "unreadable",
  BERKAS_KOSONG: "empty",
  BERKAS_TERLALU_BESAR: "too_large",
  KOLOM_TIDAK_ADA: "missing_columns",
  BARANG_BERUBAH: "changed",
  BARANG_TERLALU_BANYAK: "too_many",
  SERVER_PENUH: "busy",
  IMPOR_DIJEDA: "paused",
};

/** `status` 0 means no answer. Sending again is safe: saved items come back as "exists". */
export function classifyImportError(status: number, body: unknown): ImportFailure {
  const detail = (body as { detail?: { code?: unknown; columns?: unknown } } | null | undefined)?.detail;
  const known = typeof detail?.code === "string" ? CODES[detail.code] : undefined;
  if (known) return { code: known, columns: Array.isArray(detail?.columns) ? detail.columns.map(String) : [] };
  const code: ImportFailureCode =
    status === 0 || status === 502 || status === 503 || status === 504
      ? "network"
      : status === 401
        ? "session"
        : status === 403
          ? "forbidden"
          : status === 413
            ? "too_large"
            : status === 429
              ? "busy"
              : "server";
  return { code, columns: [] };
}

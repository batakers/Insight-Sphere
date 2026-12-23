"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import { barcodeHolder, classifyBarangError, type BarangFailure } from "@/app/lib/barang-view";
import {
  createProduct,
  updateProduct,
  type BackendProduct,
  type ProductCreateRequest,
  type ProductUpdateRequest,
} from "@/app/lib/inventory-client";
import { MOVEMENTS_KEY } from "./usePergerakanData";

export type BarangSaveRequest =
  | { mode: "new"; payload: ProductCreateRequest }
  | { mode: "edit"; productId: string; payload: ProductUpdateRequest };

export type BarangSaveResult =
  | { ok: true; product: BackendProduct }
  /** `holder`: the product that already has this barcode. */
  | { ok: false; failure: BarangFailure; holder: string | null };
export type SaveBarang = (request: BarangSaveRequest) => Promise<BarangSaveResult>;

/**
 * Saves a new or changed product. A result comes back only after the server
 * answered and the Inventaris table has reloaded, so the detail that opens next
 * shows what is stored. A refusal reloads too: the screen was out of date.
 */
export function useBarangSave(): SaveBarang {
  const queryClient = useQueryClient();
  return useCallback(
    async (request) => {
      let result: BarangSaveResult;
      try {
        const product =
          request.mode === "new"
            ? await createProduct(request.payload)
            : await updateProduct(request.productId, request.payload);
        result = { ok: true, product };
      } catch (error) {
        result =
          error instanceof ApiError
            ? { ok: false, failure: classifyBarangError(error.status, error.raw), holder: barcodeHolder(error.raw) }
            : { ok: false, failure: classifyBarangError(0, null), holder: null };
      }
      void queryClient.invalidateQueries({ queryKey: MOVEMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["pos", "products"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
      return result;
    },
    [queryClient],
  );
}

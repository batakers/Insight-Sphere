"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MOVEMENTS_KEY } from "@/app/hooks/usePergerakanData";
import { ApiError } from "@/app/lib/api";
import { classifyImportError, type ImportFailure } from "@/app/lib/impor-view";
import { importProducts, type ProductImportReport } from "@/app/lib/inventory-client";

export type ImportResult = { ok: true; report: ProductImportReport } | { ok: false; failure: ImportFailure };

/** Sends the workbook, to check it or to save it. Everything that shows items reloads after saving. */
export function useImpor() {
  const queryClient = useQueryClient();
  return useCallback(
    async (file: File, save: boolean): Promise<ImportResult> => {
      try {
        const report = await importProducts(file, save);
        if (save) {
          void queryClient.invalidateQueries({ queryKey: MOVEMENTS_KEY });
          void queryClient.invalidateQueries({ queryKey: ["inventory"] });
          void queryClient.invalidateQueries({ queryKey: ["pos", "products"] });
        }
        return { ok: true, report };
      } catch (error) {
        const failure =
          error instanceof ApiError ? classifyImportError(error.status, error.raw) : classifyImportError(0, null);
        return { ok: false, failure };
      }
    },
    [queryClient],
  );
}

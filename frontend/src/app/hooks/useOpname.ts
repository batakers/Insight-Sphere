"use client";

import { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MOVEMENTS_KEY } from "@/app/hooks/usePergerakanData";
import { ApiError } from "@/app/lib/api";
import { OPNAME_STORAGE_KEY } from "@/app/lib/end-session";
import { recordStockCount, type StockCountRequest, type StockCountResponse } from "@/app/lib/inventory-client";
import type { CountLine } from "@/app/lib/opname-view";
import { classifyMovementError, type MovementFailure } from "@/app/lib/pergerakan-view";

/** An open count sheet. */
export interface OpnameDraft {
  storeNbr: number;
  branch: string;
  /** Category or item on the sheet; null is every item. */
  scope: string | null;
  lines: CountLine[];
  note: string;
  /** New after every answer, so sending again after a lost answer counts once. */
  clientId: string;
}

function readDraft(userId: string | null): OpnameDraft | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(OPNAME_STORAGE_KEY) ?? "null") as {
      userId: string;
      draft: OpnameDraft;
    } | null;
    return stored && stored.userId === userId ? stored.draft : null;
  } catch {
    return null;
  }
}

/**
 * The open sheet, kept in this browser tab: counting a shelf takes long, and a
 * phone may reload the page when another app comes in between.
 */
export function useOpnameDraft(userId: string | null) {
  const [draft, setDraft] = useState<OpnameDraft | null>(() => readDraft(userId));
  useEffect(() => {
    if (!userId) return; // signed out: the stored sheet waits for its owner, or is gone
    try {
      if (draft) sessionStorage.setItem(OPNAME_STORAGE_KEY, JSON.stringify({ userId, draft }));
      else sessionStorage.removeItem(OPNAME_STORAGE_KEY);
    } catch {
      // No storage (private mode): the sheet still works until the page closes.
    }
  }, [draft, userId]);
  return [draft, setDraft] as const;
}

export type CountResult = { ok: true; data: StockCountResponse } | { ok: false; failure: MovementFailure };

/** Sends the sheet. Every stock number and the movement list reload after the answer. */
export function useRecordCount() {
  const queryClient = useQueryClient();
  return useCallback(
    async (payload: StockCountRequest): Promise<CountResult> => {
      let result: CountResult;
      try {
        result = { ok: true, data: await recordStockCount(payload) };
      } catch (error) {
        const failure =
          error instanceof ApiError ? classifyMovementError(error.status, error.raw) : classifyMovementError(0, null);
        result = { ok: false, failure };
      }
      void queryClient.invalidateQueries({ queryKey: MOVEMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      return result;
    },
    [queryClient],
  );
}

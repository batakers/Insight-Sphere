"use client";

import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import { classifyQueueError, type QueueFailure } from "@/app/lib/antrian-view";
import {
  fetchQueue,
  fetchWhatsappState,
  markMessageManual,
  moveQueueOrder,
  type QueueMessageKind,
  type QueueOrder,
  type QueueStatus,
} from "@/app/lib/queue-client";

/** Every queue query starts with this key; a new sale reloads it too. */
export const QUEUE_KEY = ["queue"] as const;

/** The board of one branch, or of every branch for admin and owner (null). Colleagues change it too. */
export function useQueueBoard(storeNbr: number | null, enabled: boolean) {
  const [isRetrying, setIsRetrying] = useState(false);
  const query = useQuery({
    queryKey: [...QUEUE_KEY, storeNbr],
    queryFn: () => fetchQueue(storeNbr),
    enabled,
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return { board: query.data ?? null, isError: enabled && query.isError, isRetrying, retry };
}

/** Moves one order and reloads the board; null when it worked. */
export function useQueueMove() {
  const queryClient = useQueryClient();
  return useCallback(
    async (order: Pick<QueueOrder, "id" | "status">, status: QueueStatus): Promise<QueueFailure | null> => {
      let failure: QueueFailure | null = null;
      try {
        await moveQueueOrder(order.id, order.status, status);
      } catch (error) {
        failure =
          error instanceof ApiError ? classifyQueueError(error.status, error.raw) : classifyQueueError(0, null);
      }
      await queryClient.invalidateQueries({ queryKey: QUEUE_KEY });
      return failure;
    },
    [queryClient],
  );
}

/** Notes a message that the employee sends from their own WhatsApp, then reloads the board. */
export function useManualMessage() {
  const queryClient = useQueryClient();
  return useCallback(
    async (id: string, kind: QueueMessageKind): Promise<void> => {
      // WhatsApp is open already; when the note fails, the button simply stays.
      await markMessageManual(id, kind).catch(() => undefined);
      await queryClient.invalidateQueries({ queryKey: QUEUE_KEY });
    },
    [queryClient],
  );
}

export function useWhatsappState() {
  return useQuery({ queryKey: ["queue-whatsapp"], queryFn: fetchWhatsappState, staleTime: 60_000 });
}

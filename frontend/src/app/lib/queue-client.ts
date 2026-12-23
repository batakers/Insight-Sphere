import { api } from "./api";

export type QueueStatus = "waiting" | "working" | "ready" | "taken" | "cancelled";

export interface QueueEvent {
  status: QueueStatus;
  at: string;
  /** Who did it; null for an account that is gone. */
  by: string | null;
}

/** The number a paid order got (`queue` of a sale). */
export interface QueueTicket {
  id: string;
  transaction_id: string;
  /** "A-001". */
  code: string;
  status: QueueStatus;
  customer_name: string;
  /** "62812…"; null when the customer gave none. */
  customer_phone: string | null;
  due_at: string;
  events: QueueEvent[];
}

export interface QueueOrder extends QueueTicket {
  /** "2026-12-23", the WIB day the number belongs to. */
  day: string;
  store_nbr: number;
  branch_name: string;
  jobs: { name: string; quantity: number; unit: string }[];
  total_amount: number;
  payment_method: string;
}

export interface QueueBoard {
  /** Open orders of any day, and what was taken today. */
  items: QueueOrder[];
  today_count: number;
  average_minutes: number | null;
}

/** Part of a sale whose jobs wait. */
export interface QueueRequest {
  customer_name: string;
  customer_phone?: string;
  /** Left out: the server counts it from the longest job. */
  due_at?: string;
}

export function fetchQueue(storeNbr: number | null): Promise<QueueBoard> {
  return api<QueueBoard>("/queue", { query: storeNbr === null ? {} : { store_nbr: storeNbr } });
}

/** One step forward or back; 409 when someone else was first. */
export function moveQueueOrder(id: string, current: QueueStatus, status: QueueStatus): Promise<QueueOrder> {
  return api<QueueOrder>(`/queue/${id}/status`, { method: "POST", body: { current, status } });
}

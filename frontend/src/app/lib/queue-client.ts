import { api } from "./api";

export type QueueStatus = "waiting" | "working" | "ready" | "taken" | "cancelled";

export interface QueueEvent {
  status: QueueStatus;
  at: string;
  /** Who did it; null for an account that is gone. */
  by: string | null;
}

export type QueueMessageKind = "created" | "ready";
/** "noted": the server has no Fonnte token, so nothing was sent. */
export type QueueMessageStatus = "pending" | "sent" | "failed" | "noted" | "manual";

export interface QueueMessage {
  kind: QueueMessageKind;
  status: QueueMessageStatus;
  at: string;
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
  /** WhatsApp to the customer; empty without a phone number. */
  messages: QueueMessage[];
}

export interface QueueOrder extends Omit<QueueTicket, "transaction_id"> {
  /** This and the two amounts below are null for an order that someone else sold. */
  transaction_id: string | null;
  /** "2026-12-23", the WIB day the number belongs to. */
  day: string;
  store_nbr: number;
  branch_name: string;
  jobs: { name: string; quantity: number; unit: string }[];
  total_amount: number | null;
  payment_method: string | null;
  /** Text for the Kabari button, for the present step; null without a phone number. */
  manual_message: { kind: QueueMessageKind; text: string } | null;
}

export interface QueueBoard {
  /** Open orders of any day, and what was taken today. */
  items: QueueOrder[];
  /** Orders that are not in `items`: each status shows at most 200. */
  hidden_count: number;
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

/** Notes that an employee sends this message from their own WhatsApp. */
export function markMessageManual(id: string, kind: QueueMessageKind): Promise<QueueOrder> {
  return api<QueueOrder>(`/queue/${id}/messages/${kind}/manual`, { method: "POST" });
}

/** For Pengaturan. The token itself never leaves the server. */
export interface WhatsappState {
  enabled: boolean;
  /** The demo never sends by itself, even with a token on the server. */
  demo: boolean;
  /** Automatic messages of the last 7 days. */
  sent: number;
  failed: number;
  last_failure: string | null;
  examples: string[];
}

export function fetchWhatsappState(): Promise<WhatsappState> {
  return api<WhatsappState>("/queue/whatsapp");
}

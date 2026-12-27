/**
 * Queue rules (SPEC 4.8, T4-02)
 * =============================
 * Pure functions: what the cashier fills in for an order that waits, and the
 * columns of the Antrian board. Times are WIB on any device clock. The server
 * decides in the end. Tested in `tests/ui/antrian.test.mjs`.
 */
import type { CartItem } from "../types/pos";
import type { QueueMessageStatus, QueueOrder, QueueRequest, QueueStatus } from "./queue-client";

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;
const WIB_MS = 7 * 60 * MINUTE_MS;

/* ---------- Cashier ---------- */

/** Same as the server, for a service that normally does not wait. */
const DEFAULT_WORK_MINUTES = 30;

export function isQueued(item: Pick<CartItem, "is_service" | "waiting">): boolean {
  return item.is_service === true && item.waiting === true;
}

/** The longest job counts; null when nothing in the cart waits. */
export function workMinutes(items: readonly Pick<CartItem, "is_service" | "waiting" | "work_minutes">[]): number | null {
  const minutes = items.filter(isQueued).map((item) => item.work_minutes ?? DEFAULT_WORK_MINUTES);
  return minutes.length === 0 ? null : Math.max(...minutes);
}

export interface QueueDraft {
  name: string;
  phone: string;
  /** "2026-12-23T15:30" (WIB) when the cashier changed it; null follows the work time. */
  dueAt: string | null;
}

export const EMPTY_QUEUE: QueueDraft = { name: "", phone: "", dueAt: null };

/** The promised time as a WIB datetime-local value. */
export function dueInput(now: number, minutes: number): string {
  return new Date(now + minutes * MINUTE_MS + WIB_MS).toISOString().slice(0, 16);
}

function wibIso(input: string): string {
  return `${input}:00+07:00`;
}

/** Same check as the server: 0812…, 62812…, or +62 812…. */
function isMobile(raw: string): boolean {
  const digits = raw.replace(/[\s().+-]/g, "");
  return /^628\d{7,11}$/.test(digits.startsWith("0") ? `62${digits.slice(1)}` : digits);
}

export type QueueErrors = Partial<{ name: "required"; phone: "invalid"; dueAt: "past" }>;

export function queueErrors(draft: QueueDraft, now: number): QueueErrors {
  const errors: QueueErrors = {};
  if (!draft.name.trim()) errors.name = "required";
  if (draft.phone.trim() && !isMobile(draft.phone)) errors.phone = "invalid";
  if (draft.dueAt !== null && !(Date.parse(wibIso(draft.dueAt)) > now)) errors.dueAt = "past";
  return errors;
}

export function queueRequest(draft: QueueDraft): QueueRequest {
  return {
    customer_name: draft.name.trim(),
    ...(draft.phone.trim() ? { customer_phone: draft.phone.trim() } : {}),
    ...(draft.dueAt === null ? {} : { due_at: wibIso(draft.dueAt) }),
  };
}

/* ---------- Time ---------- */

function wibDay(ms: number): string {
  return new Date(ms + WIB_MS).toISOString().slice(0, 10);
}

/** "15.30" today, "24 Des, 10.00" on another day. */
export function formatDue(iso: string, now: number, lang: string): string {
  const at = Date.parse(iso);
  const sameDay = wibDay(at) === wibDay(now);
  return new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", {
    ...(sameDay ? {} : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(at);
}

export type Duration = { minutes: number } | { hours: number; minutes: number } | { days: number };

export function duration(minutes: number): Duration {
  if (minutes >= DAY_MINUTES) return { days: Math.floor(minutes / DAY_MINUTES) };
  return minutes < 60 ? { minutes } : { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/* ---------- Board ---------- */

const STEPS: readonly QueueStatus[] = ["waiting", "working", "ready", "taken"];
const FORGOTTEN_DAYS = 7;

export function nextStatus(status: QueueStatus): QueueStatus | null {
  const step = STEPS.indexOf(status);
  return step < 0 ? null : (STEPS[step + 1] ?? null);
}

export function previousStatus(status: QueueStatus): QueueStatus | null {
  return STEPS[STEPS.indexOf(status) - 1] ?? null;
}

const minutesSince = (iso: string, now: number) => Math.floor((now - Date.parse(iso)) / MINUTE_MS);

/** Minutes past the promise, only while the work is not done. */
export function lateMinutes(order: Pick<QueueOrder, "status" | "due_at">, now: number): number | null {
  if (order.status !== "waiting" && order.status !== "working") return null;
  const late = minutesSince(order.due_at, now);
  return late > 0 ? late : null;
}

/** When the order got its present status. */
export function statusSince(order: Pick<QueueOrder, "events">): string {
  return order.events[order.events.length - 1].at;
}

/** Minutes a finished order has been waiting for its customer. */
export function readyMinutes(order: Pick<QueueOrder, "status" | "events">, now: number): number | null {
  return order.status === "ready" ? Math.max(0, minutesSince(statusSince(order), now)) : null;
}

export function isForgotten(order: Pick<QueueOrder, "status" | "events">, now: number): boolean {
  return (readyMinutes(order, now) ?? 0) > FORGOTTEN_DAYS * DAY_MINUTES;
}

export type QueueTab = "open" | "late" | "taken" | "all";
export const QUEUE_TABS: readonly QueueTab[] = ["open", "late", "taken", "all"];

function inTab(order: QueueOrder, tab: QueueTab, now: number): boolean {
  if (tab === "all") return true;
  if (tab === "taken") return order.status === "taken";
  if (tab === "late") return lateMinutes(order, now) !== null;
  return order.status !== "taken";
}

export function queueCounts(orders: readonly QueueOrder[], now: number): Record<QueueTab, number> {
  const count = (tab: QueueTab) => orders.filter((order) => inTab(order, tab, now)).length;
  return { open: count("open"), late: count("late"), taken: count("taken"), all: orders.length };
}

export interface QueueColumn {
  status: QueueStatus;
  orders: QueueOrder[];
}

/** One column per status of the tab. The server sorts by the promised time. */
export function queueColumns(
  orders: readonly QueueOrder[],
  filter: { tab: QueueTab; query: string },
  now: number,
): QueueColumn[] {
  const query = filter.query.trim().toLowerCase();
  const shown = orders.filter(
    (order) =>
      inTab(order, filter.tab, now) &&
      (order.code.toLowerCase().includes(query) || order.customer_name.toLowerCase().includes(query)),
  );
  const statuses: readonly QueueStatus[] =
    filter.tab === "taken" ? ["taken"] : filter.tab === "all" ? STEPS : STEPS.slice(0, 3);
  return statuses.map((status) => ({ status, orders: shown.filter((order) => order.status === status) }));
}

type MessagedOrder = Pick<QueueOrder, "status" | "customer_phone" | "messages" | "manual_message">;

/** Did the customer hear about the present step? null when nothing has to be sent any more. */
export function messageState(order: MessagedOrder): QueueMessageStatus | "none" | null {
  if (order.status === "taken" || order.status === "cancelled") return null;
  // The demo keeps no phone numbers, but the server still sends it a text.
  if (order.customer_phone === null && order.manual_message === null) return "none";
  const kind = order.status === "ready" ? "ready" : "created";
  return order.messages.find((message) => message.kind === kind)?.status ?? "noted";
}

/** The Kabari button: not while Fonnte still sends the message, and not after it did. */
export function needsManualMessage(order: MessagedOrder): boolean {
  const state = messageState(order);
  return state === "failed" || state === "noted" || state === "manual";
}

/** Without a number (the demo) WhatsApp asks who to send it to. */
export function whatsappUrl(phone: string | null, text: string): string {
  return `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`;
}

const STRIP_SIZE = 8;

/** What the cashier should see first: late, then ready, then the nearest promise. */
export function stripOrders(orders: readonly QueueOrder[], now: number): QueueOrder[] {
  const rank = (order: QueueOrder) => (lateMinutes(order, now) !== null ? 0 : order.status === "ready" ? 1 : 2);
  return orders
    .filter((order) => order.status !== "taken")
    .sort((a, b) => rank(a) - rank(b) || Date.parse(a.due_at) - Date.parse(b.due_at))
    .slice(0, STRIP_SIZE);
}

export type QueueFailure = "changed" | "not_found" | "forbidden" | "session" | "network" | "server";

/** `status` 0: no answer from the server. */
export function classifyQueueError(status: number, raw: unknown): QueueFailure {
  const code = (raw as { detail?: { code?: unknown } } | null)?.detail?.code;
  if (code === "ANTRIAN_SUDAH_BERUBAH") return "changed";
  if (status === 404) return "not_found";
  if (status === 0) return "network";
  if (status === 401) return "session";
  return status === 403 ? "forbidden" : "server";
}

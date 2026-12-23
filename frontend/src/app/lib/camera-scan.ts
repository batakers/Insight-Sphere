/** Aturan scan barcode lewat kamera di Kasir (SPEC 4.6), tanpa kamera dan tanpa React. */

/** Barcode yang hilang dari kamera selama ini dihitung sebagai barang berikutnya. */
export const REPEAT_AFTER_MS = 1_200;

export type CameraProblem = "denied" | "missing" | "insecure" | "failed";
export type CameraState = "starting" | "scanning" | CameraProblem;

export type ScanResult =
  | { kind: "added"; name: string }
  | { kind: "full"; name: string }
  | { kind: "unknown"; code: string };

/** Catat barcode yang terlihat; true kalau ini barang baru, bukan barang yang masih di depan kamera. */
export function noteScan(seen: Map<string, number>, code: string, now: number): boolean {
  const last = seen.get(code);
  seen.set(code, now);
  return last === undefined || now - last >= REPEAT_AFTER_MS;
}

export function cameraProblem(error: unknown): CameraProblem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
  return "failed";
}

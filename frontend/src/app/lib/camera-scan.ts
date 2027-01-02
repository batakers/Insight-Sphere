/** Aturan scan barcode lewat kamera di Kasir (SPEC 4.6), tanpa kamera dan tanpa React. */
import type { ReaderOptions } from "zxing-wasm/reader";

/** Barcode yang hilang dari kamera selama ini dihitung sebagai barang berikutnya. */
export const REPEAT_AFTER_MS = 1_200;

export type CameraProblem = "denied" | "missing" | "insecure" | "failed";
export type CameraState = "starting" | "scanning" | CameraProblem;

/** Satu kode per gambar: mencari sampai 255 kode membuat setiap pembacaan dua kali lebih lama. */
export const READER_OPTIONS = {
  formats: ["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "Code39"],
  textMode: "Plain",
  maxNumberOfSymbols: 1,
  tryInvert: false,
} satisfies ReaderOptions;

export type ScanResult =
  | { kind: "added"; name: string; quantity: number }
  | { kind: "full"; name: string }
  | { kind: "unknown"; code: string };

interface Size {
  width: number;
  height: number;
}

/** Bagian tengah gambar kamera yang dibaca: selebar yang terlihat di kotaknya (`object-cover`), sedikit lebih tinggi dari bingkai. */
export function scanArea(video: Size, view: Size): (Size & { x: number; y: number }) | null {
  const scale = Math.max(view.width / video.width, view.height / video.height);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const width = Math.round(Math.min(video.width, view.width / scale));
  const height = Math.round(Math.min(video.height, view.height / scale, width * 0.75));
  return { x: Math.round((video.width - width) / 2), y: Math.round((video.height - height) / 2), width, height };
}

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

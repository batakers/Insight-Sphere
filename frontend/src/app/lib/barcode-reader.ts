/**
 * Pembaca barcode untuk kamera. Berkas wasm-nya (sekitar 1 MB) disajikan aplikasi sendiri,
 * bukan dari CDN, dan baru diunduh saat kamera pertama kali dibuka.
 */
import { prepareZXingModule, purgeZXingModule, readBarcodes } from "zxing-wasm/reader";
import { READER_OPTIONS, scanArea } from "./camera-scan";

const WASM_URL = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;
const OVERRIDES = {
  locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? WASM_URL : prefix + path),
};

/** Selesai saat pembacanya sudah terunduh dan siap. Fungsinya membaca satu barcode dari gambar kamera sekarang. */
export async function loadBarcodeReader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  try {
    await prepareZXingModule({ overrides: OVERRIDES, fireImmediately: true });
  } catch (error) {
    // Pustakanya menyimpan unduhan yang gagal. Tanpa ini, membuka kamera lagi tetap gagal sampai halaman dimuat ulang.
    purgeZXingModule();
    throw error;
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("canvas 2d tidak tersedia");

  return async (video) => {
    const area = scanArea(
      { width: video.videoWidth, height: video.videoHeight },
      { width: video.clientWidth, height: video.clientHeight },
    );
    if (!area) return null;
    const { x, y, width, height } = area;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    context.drawImage(video, x, y, width, height, 0, 0, width, height);
    const [found] = await readBarcodes(context.getImageData(0, 0, width, height), READER_OPTIONS);
    return found?.text ?? null;
  };
}

/**
 * Pembaca barcode untuk kamera. Berkas wasm-nya (sekitar 1 MB) disajikan aplikasi sendiri,
 * bukan dari CDN, dan baru diunduh saat kamera pertama kali dibuka.
 */
import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";

const WASM_URL = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;

prepareZXingModule({
  overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? WASM_URL : prefix + path) },
});

export function createBarcodeReader(): BarcodeDetector {
  return new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"] });
}

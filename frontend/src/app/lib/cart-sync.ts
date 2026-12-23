/**
 * Sinkronisasi keranjang POS dengan data produk terbaru.
 *
 * Backend menghitung total dari harga di tabel produk dan menolak versi stok
 * yang usang, jadi keranjang (yang tersimpan di localStorage) harus mengikuti
 * harga dan versi terbaru supaya total di layar sama dengan yang dicatat.
 */
import type { CartItem, PriceTier, Product } from "../types/pos";

/** Selisih di bawah ini dianggap pembulatan, bukan perubahan harga. */
const TOTAL_EPSILON = 0.5;

/** Harga satuan untuk `quantity`: tingkat tertinggi yang tercapai berlaku untuk semuanya (SPEC 4.8). */
function unitPrice(price: number, tiers: readonly PriceTier[] | undefined, quantity: number): number {
  return tiers?.findLast((tier) => quantity >= tier.min_quantity)?.price ?? price;
}

/** Baris keranjang dengan jumlah baru; harga layanan ikut jumlahnya. */
export function withQuantity(item: CartItem, quantity: number): CartItem {
  return { ...item, quantity, price: unitPrice(item.price, item.tiers, quantity), held_quantity: undefined };
}

function sameTiers(a: readonly PriceTier[] | undefined, b: readonly PriceTier[] | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Perbarui harga dan `version_at_add` item keranjang dari produk terbaru.
 * Item `custom_price` tetap memakai harga yang diketik kasir. Mengembalikan
 * array yang sama kalau tidak ada perubahan, supaya state React tidak berubah.
 */
export function syncCartItems(items: CartItem[], products: Product[]): CartItem[] {
  if (items.length === 0 || products.length === 0) return items;

  const byId = new Map(products.map((product) => [product.id, product]));
  let changed = false;
  const next = items.map((item) => {
    const product = byId.get(item.product_id);
    if (!product) return item;
    const price = item.custom_price ? item.price : unitPrice(product.base_price, product.tiers, item.quantity);
    const sameStock = product.version === item.version_at_add;
    if (price === item.price && sameStock && sameTiers(item.tiers, product.tiers)) return item;
    changed = true;
    return { ...item, price, tiers: product.tiers, version_at_add: product.version };
  });
  return changed ? next : items;
}

/** Subtotal keranjang sebelum diskon, sebanding dengan total yang dihitung backend. */
export function cartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

/** True kalau total yang dicatat backend berbeda dari total keranjang setelah diskon. */
export function hasTotalDrift(serverTotal: number, items: CartItem[], discountAmount = 0): boolean {
  return Math.abs(serverTotal - (cartSubtotal(items) - discountAmount)) >= TOTAL_EPSILON;
}

/**
 * Aturan kartu produk di katalog Kasir (SPEC 7, Tahap 1R: kartu bertempat
 * foto dengan tombol bulat arang "+", tombol − / + untuk barang yang sudah
 * di keranjang, dan "Habis" untuk stok 0).
 *
 * Fungsi murni tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */

/** Bagian `Product` yang dibutuhkan aturan katalog. */
export interface CatalogProduct {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  category?: string;
  current_stock: number;
  is_service?: boolean;
  min_qty?: number;
  /** Stok minimum cabang dari `GET /inventory/stock`. */
  min_stock?: number;
}

export interface ProductCardState {
  /** "out_of_stock" saat stok 0 atau kurang; layanan tidak punya stok. */
  status: "available" | "out_of_stock";
  /** Stok di atas 0 tapi sudah di batas minimum cabang (kritis, SPEC 4.11). */
  lowStock: boolean;
  /** Jumlah di keranjang. */
  quantity: number;
  /** Barang sudah di keranjang: tampil − / +, bukan tombol "+" saja. */
  inCart: boolean;
  /** "+" boleh ditekan: masih ada stok yang belum masuk keranjang. */
  canIncrement: boolean;
  /** "−" boleh ditekan: di atas jumlah minimum, atau baris terhapus di 1. */
  canDecrement: boolean;
}

export function productCardState(product: CatalogProduct, quantityInCart: number): ProductCardState {
  const quantity = Math.max(0, Math.trunc(quantityInCart));
  const stock = product.current_stock;
  const tracked = !product.is_service;
  const outOfStock = tracked && stock <= 0;
  const floor = product.min_qty ?? 1;

  return {
    status: outOfStock ? "out_of_stock" : "available",
    lowStock: tracked && stock > 0 && product.min_stock !== undefined && stock <= product.min_stock,
    quantity,
    inCart: quantity > 0,
    canIncrement: tracked ? quantity < stock : true,
    canDecrement: quantity > 0 && (quantity > floor || floor === 1),
  };
}

/** Isi kisi: nama atau kode yang mengandung pencarian, dalam satu kategori ("all" = semua). */
export function searchCatalog<P extends CatalogProduct>(products: readonly P[], query: string, category: string): P[] {
  const q = query.trim().toLowerCase();
  return products.filter(
    (product) =>
      (category === "all" || product.category === category) &&
      // Barcode hanya utuh: potongannya bisa sama dengan angka di nama barang lain.
      (product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.barcode?.toLowerCase() === q),
  );
}

/** Barang dengan barcode, lalu SKU, yang sama persis (SPEC 4.6). */
export function findByCode<P extends CatalogProduct>(products: readonly P[], code: string): P | null {
  const q = code.trim().toLowerCase();
  if (!q) return null;
  return (
    products.find((product) => product.barcode?.toLowerCase() === q) ??
    products.find((product) => product.sku.toLowerCase() === q) ??
    null
  );
}

/** Hasil kamera: barang yang barcode atau SKU-nya sama persis. UPC 12 angka sama dengan EAN 13 angka berawalan nol. */
export function findScanned<P extends CatalogProduct>(products: readonly P[], code: string): P | null {
  const other = /^0\d{12}$/.test(code) ? code.slice(1) : /^\d{12}$/.test(code) ? `0${code}` : null;
  return findByCode(products, code) ?? (other === null ? null : findByCode(products, other));
}

/**
 * Hasil scan atau Enter di kolom cari: barang dengan barcode yang sama persis,
 * lalu SKU yang sama persis (SPEC 4.6), atau satu-satunya barang yang cocok dengan pencarian. Selain itu
 * null, supaya Enter tidak menambah barang yang salah.
 *
 * `everything`: barang dan layanan sekaligus, supaya scan tetap jalan di tab Layanan.
 */
export function findScanMatch<P extends CatalogProduct>(
  products: readonly P[],
  query: string,
  everything: readonly P[] = products,
): P | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const exact = findByCode(everything, q);
  if (exact) return exact;
  const matches = products.filter(
    (product) => product.name.toLowerCase().includes(q) || product.sku.toLowerCase().includes(q),
  );
  return matches.length === 1 ? matches[0] : null;
}

/** Pesanan yang ditahan hanya dipulihkan ke keranjang kosong, supaya tidak tercampur. */
export function canRestoreHeld(currentItemCount: number): boolean {
  return currentItemCount === 0;
}

/** Baris pesanan yang ditahan (bagian `CartItem` yang dibutuhkan). */
export interface HeldLine {
  product_id: string;
  name: string;
  quantity: number;
  /** Jumlah saat ditahan, kalau dipotong ke stok saat dipulihkan. */
  held_quantity?: number;
}

/**
 * Pulihkan pesanan yang ditahan dengan stok sekarang: jumlah barang yang
 * stoknya kurang dipotong ke stok dan diberi `held_quantity` (catatan di
 * baris), barang yang habis dibuang dan namanya dikembalikan di `removed`.
 * Layanan dan barang yang tidak lagi ada di katalog tidak diubah.
 */
export function capHeldItems<L extends HeldLine>(
  items: readonly L[],
  products: readonly CatalogProduct[],
): { items: L[]; removed: string[] } {
  const byId = new Map(products.map((product) => [product.id, product]));
  const kept: L[] = [];
  const removed: string[] = [];
  for (const item of items) {
    const product = byId.get(item.product_id);
    if (!product || product.is_service || item.quantity <= product.current_stock) {
      kept.push({ ...item, held_quantity: undefined });
    } else if (product.current_stock <= 0) {
      removed.push(item.name);
    } else {
      kept.push({ ...item, quantity: product.current_stock, held_quantity: item.quantity });
    }
  }
  return { items: kept, removed };
}

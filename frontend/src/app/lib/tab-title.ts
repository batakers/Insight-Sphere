/**
 * Judul tab browser (DESIGN 3): teks yang sama dengan kepala halamannya, lalu
 * merek. Alamat dengan bagian yang berubah-ubah ditulis dengan `*`.
 */
const BRAND = "Ritma";
/** Struk dibuka pembeli toko, jadi tanpa merek aplikasinya. */
const RECEIPT = "/struk/*";

const TITLE_KEYS: Record<string, string> = {
  "/": "menu.home",
  "/kasir": "kasir.title",
  "/riwayat-transaksi": "riwayat.title",
  "/manajemen-kas": "shiftkas.title",
  "/antrian": "antrian.title",
  "/promo": "promo.title",
  "/inventaris": "inventaris.title",
  "/inventaris/impor": "impor.title",
  "/inventaris/layanan": "layanan.title",
  "/pergerakan-stok": "gerak.title",
  "/pergerakan-stok/opname": "opname.title",
  "/saran-restok": "restok.title",
  "/laporan": "lap.title",
  "/penjelasan-ai": "ai.title",
  "/mlops": "mlops.title",
  "/manajemen-pengguna": "pengguna.title",
  "/cabang": "cabang.title",
  "/pengaturan": "set.header",
  "/profil": "profil.title",
  "/katalog": "katalog.title",
  "/login": "auth.signin.title",
  "/login/forgot-password": "auth.forgotpin.title",
  "/reset-password/*": "auth.newpin.pin",
  "/accept-invite/*": "auth.join.tab",
  [RECEIPT]: "struk.title",
};

const withoutLastPart = (pathname: string) => pathname.replace(/\/[^/]+$/, "/*");

export function tabTitleKey(pathname: string): string | null {
  return TITLE_KEYS[pathname] ?? TITLE_KEYS[withoutLastPart(pathname)] ?? null;
}

export function tabTitle(pathname: string, t: (key: string) => string): string {
  const key = tabTitleKey(pathname);
  if (!key) return BRAND;
  return withoutLastPart(pathname) === RECEIPT ? t(key) : `${t(key)} | ${BRAND}`;
}

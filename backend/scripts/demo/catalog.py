"""Toko contoh untuk demo: cabang, pegawai, barang, dan layanannya. Semua nama fiktif."""
from dataclasses import dataclass
from typing import Optional

from domains.identity.constants import ROLE_CASHIER, ROLE_INVENTORY_MANAGER, ROLE_OWNER

STORE_NAME = "Toko Contoh Ritma"
RECEIPT_THANKS = "Terima kasih sudah mencoba demo Ritma"

BRANCHES = (
    (1, "MLT", "Cabang Melati", "Jl. Contoh Melati No. 1"),
    (2, "KNG", "Cabang Kenanga", "Jl. Contoh Kenanga No. 2"),
    (3, "DHL", "Cabang Dahlia", "Jl. Contoh Dahlia No. 3"),
)

# (username, nama, peran, cabang). Tiga akun `demo_*` bisa dimasuki pengunjung.
STAFF = (
    ("demo_pemilik", "Rani Wijaya", ROLE_OWNER, None),
    ("demo_kasir", "Dimas Pratama", ROLE_CASHIER, 1),
    ("demo_stok", "Sari Utami", ROLE_INVENTORY_MANAGER, 1),
    ("kasir_melati", "Bayu Santoso", ROLE_CASHIER, 1),
    ("kasir_kenanga", "Nita Lestari", ROLE_CASHIER, 2),
    ("stok_kenanga", "Fajar Hidayat", ROLE_INVENTORY_MANAGER, 2),
    ("kasir_dahlia", "Yuni Astuti", ROLE_CASHIER, 3),
    ("stok_dahlia", "Reza Maulana", ROLE_INVENTORY_MANAGER, 3),
)

CUSTOMERS = ("Andi", "Bu Ratna", "Dewi", "Pak Hadi", "Intan", "Joko", "Lia", "Mira", "Pak Tono", "Vina")


@dataclass(frozen=True)
class Goods:
    sku: str
    name: str
    category: str
    unit: str
    price: int
    cost: int
    weight: int  # seberapa sering dibeli
    target: int  # stok setelah diisi ulang
    family: str = "SCHOOL AND OFFICE SUPPLIES"

    @property
    def pack_size(self) -> int | None:
        """Isi per dus saat membeli; barang yang tidak disebut dibeli satuan."""
        return PACK_SIZES.get(self.sku)


@dataclass(frozen=True)
class Service:
    sku: str
    name: str
    category: str
    unit: str
    price: int
    cost: int
    weight: int
    quantities: tuple[int, ...]
    tiers: tuple[tuple[int, int], ...] = ()
    work_minutes: Optional[int] = None  # diisi = biasanya ditunggu, jadi masuk antrian


PACK_SIZES = {
    "KRT-A4-70": 5, "KRT-A4-80": 5, "KRT-F4-70": 5, "TLS-PLP-H": 12, "TLS-PLP-B": 12, "TLS-PSL-2B": 12,
    "TLS-HAPUS": 20, "TLS-SPIDOL": 12, "BUK-TULIS": 10, "MAP-PLASTIK": 12, "MAP-KERTAS": 50, "MAP-AMPLOP": 100,
    "RKT-LAKBAN": 6, "RKT-LEM": 12, "RKT-STAPLES": 20, "MNM-AIR": 24, "MNM-TEH": 24,
}

GOODS = (
    Goods("KRT-A4-70", "Kertas HVS A4 70 gram", "Kertas", "rim", 52_000, 44_000, 9, 60),
    Goods("KRT-A4-80", "Kertas HVS A4 80 gram", "Kertas", "rim", 60_000, 51_000, 5, 40),
    Goods("KRT-F4-70", "Kertas HVS F4 70 gram", "Kertas", "rim", 58_000, 49_000, 6, 45),
    Goods("KRT-FOTO", "Kertas foto glossy A4", "Kertas", "pak", 32_000, 24_000, 2, 24),
    Goods("KRT-WARNA", "Kertas warna A4", "Kertas", "pak", 28_000, 21_000, 2, 24),
    Goods("KRT-BUFALO", "Kertas buffalo A4", "Kertas", "pak", 18_000, 13_000, 2, 24),
    Goods("TLS-PLP-H", "Pulpen gel hitam 0,5", "Alat Tulis", "pcs", 5_000, 3_200, 12, 140),
    Goods("TLS-PLP-B", "Pulpen gel biru 0,5", "Alat Tulis", "pcs", 5_000, 3_200, 8, 100),
    Goods("TLS-PSL-2B", "Pensil 2B", "Alat Tulis", "pcs", 4_000, 2_600, 9, 110),
    Goods("TLS-HAPUS", "Penghapus putih", "Alat Tulis", "pcs", 3_000, 1_800, 6, 80),
    Goods("TLS-RAUTAN", "Rautan pensil", "Alat Tulis", "pcs", 3_500, 2_000, 4, 60),
    Goods("TLS-SPIDOL", "Spidol papan tulis hitam", "Alat Tulis", "pcs", 9_500, 6_800, 5, 60),
    Goods("TLS-STABILO", "Stabilo kuning", "Alat Tulis", "pcs", 11_000, 7_800, 4, 50),
    Goods("TLS-TIPEX", "Koreksi cair", "Alat Tulis", "pcs", 7_500, 5_000, 4, 50),
    Goods("TLS-RULER", "Penggaris 30 cm", "Alat Tulis", "pcs", 5_500, 3_300, 3, 45),
    Goods("BUK-TULIS", "Buku tulis 58 lembar", "Buku", "pcs", 6_000, 4_300, 9, 120),
    Goods("BUK-GAMBAR", "Buku gambar A4", "Buku", "pcs", 8_500, 6_000, 4, 50),
    Goods("BUK-FOLIO", "Buku folio bergaris", "Buku", "pcs", 18_000, 13_000, 2, 30),
    Goods("BUK-NOTA", "Buku nota 2 rangkap", "Buku", "pcs", 7_000, 4_800, 4, 50),
    Goods("BUK-KWIT", "Buku kwitansi", "Buku", "pcs", 6_000, 4_000, 3, 40),
    Goods("MAP-PLASTIK", "Map plastik kancing", "Map dan Arsip", "pcs", 4_500, 2_900, 7, 90),
    Goods("MAP-KERTAS", "Map kertas folio", "Map dan Arsip", "pcs", 2_000, 1_100, 8, 120),
    Goods("MAP-ORDNER", "Ordner folio", "Map dan Arsip", "pcs", 28_000, 20_500, 2, 20),
    Goods("MAP-AMPLOP", "Amplop cokelat F4", "Map dan Arsip", "pcs", 1_500, 800, 9, 150),
    Goods("MAP-AMP-P", "Amplop putih panjang", "Map dan Arsip", "pak", 16_000, 11_500, 2, 25),
    Goods("RKT-LEM", "Lem kertas stik", "Perekat dan Klip", "pcs", 8_000, 5_500, 5, 60),
    Goods("RKT-LAKBAN", "Lakban bening 2 inci", "Perekat dan Klip", "pcs", 12_000, 8_500, 5, 50),
    Goods("RKT-SELOTIP", "Selotip kecil", "Perekat dan Klip", "pcs", 3_500, 2_000, 5, 70),
    Goods("RKT-KLIP", "Klip kertas", "Perekat dan Klip", "pak", 4_000, 2_400, 4, 50),
    Goods("RKT-STAPLES", "Isi staples no. 10", "Perekat dan Klip", "pak", 3_000, 1_900, 6, 80),
    Goods("RKT-BINDER", "Binder clip 32 mm", "Perekat dan Klip", "pak", 13_000, 9_000, 2, 25),
    Goods("ALT-STAPLER", "Stapler kecil", "Peralatan", "pcs", 17_000, 12_000, 2, 20),
    Goods("ALT-GUNTING", "Gunting sedang", "Peralatan", "pcs", 14_000, 9_800, 2, 22),
    Goods("ALT-CUTTER", "Cutter kecil", "Peralatan", "pcs", 8_000, 5_200, 3, 30),
    Goods("ALT-KALK", "Kalkulator 12 digit", "Peralatan", "pcs", 65_000, 48_000, 1, 10, "HARDWARE"),
    Goods("ALT-FD16", "Flashdisk 16 GB", "Peralatan", "pcs", 55_000, 41_000, 2, 15, "HARDWARE"),
    Goods("ALT-TINTA-H", "Tinta printer hitam 70 ml", "Peralatan", "botol", 45_000, 33_000, 2, 18, "HARDWARE"),
    Goods("MNM-AIR", "Air mineral 600 ml", "Minuman", "botol", 4_000, 2_500, 10, 120, "BEVERAGES"),
    Goods("MNM-TEH", "Teh botol 350 ml", "Minuman", "botol", 5_500, 4_000, 6, 72, "BEVERAGES"),
)

SERVICES = (
    Service("FTK-HP", "Fotokopi hitam putih A4", "Fotokopi dan Cetak", "lembar", 300, 110, 22,
            (2, 4, 5, 8, 10, 20, 35, 60, 120, 240), ((100, 250), (500, 200))),
    Service("FTK-WRN", "Fotokopi warna A4", "Fotokopi dan Cetak", "lembar", 1_500, 700, 6, (1, 2, 4, 10, 60),
            ((50, 1_200),)),
    Service("PRT-HP", "Print hitam putih A4", "Fotokopi dan Cetak", "lembar", 500, 150, 14, (1, 3, 5, 12, 40, 80),
            ((50, 400),)),
    Service("PRT-WRN", "Print warna A4", "Fotokopi dan Cetak", "lembar", 2_000, 850, 7, (1, 2, 4, 10)),
    Service("SCN", "Scan dokumen", "Fotokopi dan Cetak", "lembar", 1_000, 100, 4, (1, 2, 5, 10)),
    Service("LAM-A4", "Laminating A4", "Jilid dan Laminating", "lembar", 5_000, 1_600, 4, (1, 2, 4)),
    Service("JLD-SPR", "Jilid spiral", "Jilid dan Laminating", "buku", 12_000, 4_500, 4, (1, 2, 3),
            ((10, 10_000),), 30),
    Service("JLD-HC", "Jilid hard cover", "Jilid dan Laminating", "buku", 35_000, 16_000, 1, (1, 2, 3), (), 120),
    Service("FOTO-4R", "Cetak foto 4R", "Foto", "lembar", 3_000, 1_100, 3, (4, 6, 12, 24), ((20, 2_500),), 20),
)

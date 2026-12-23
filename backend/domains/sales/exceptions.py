"""
Sales Domain Exceptions — error checkout dengan kode stabil untuk UI.

Turunan ValueError supaya penangan lama yang menangkap ValueError tetap jalan.
`code` dipakai frontend untuk memilih pesan; `message` untuk log dan klien API.
"""
from typing import Any, Optional

from domains.identity.constants import LOGIN_FAILURE_WINDOW_MINUTES


class CheckoutError(ValueError):
    status_code = 400
    code = "CHECKOUT_INVALID"
    headers: Optional[dict[str, str]] = None

    def __init__(self, message: str, *, product_id: Optional[str] = None, **extra: Any) -> None:
        super().__init__(message)
        self.message = message
        self.product_id = product_id
        self.extra = extra

    def to_detail(self) -> dict:
        detail = {"code": self.code, "message": self.message}
        if self.product_id is not None:
            detail["product_id"] = self.product_id
        detail.update(self.extra)
        return detail


class ProductUnavailableError(CheckoutError):
    """Produk tidak ada, sudah dihapus, atau tidak aktif."""

    code = "PRODUK_TIDAK_TERSEDIA"


class BranchInactiveError(CheckoutError):
    """Cabang sudah dinonaktifkan, jadi tidak boleh berjualan."""

    code = "CABANG_TIDAK_AKTIF"


class InsufficientStockError(CheckoutError):
    """Jumlah yang dibeli melebihi stok toko."""

    status_code = 409
    code = "STOK_TIDAK_CUKUP"


class StockVersionConflictError(CheckoutError):
    """Versi stok di keranjang sudah usang karena transaksi lain (optimistic locking)."""

    status_code = 409
    code = "STOK_CONFLICT"


class PromoChangedError(CheckoutError):
    """Promo mulai, berakhir, atau berubah sejak keranjang dihitung (SPEC 4.8); kasir mengecek total baru."""

    status_code = 409
    code = "PROMO_BERUBAH"


class StoreAccessDeniedError(CheckoutError):
    """Pengguna toko (bukan admin/owner) mencatat transaksi untuk toko lain."""

    status_code = 403
    code = "AKSES_TOKO_DITOLAK"


class PaymentMethodUnknownError(CheckoutError):
    """Metode bayar selain Tunai (`CASH`) dan QRIS (SPEC 4.2)."""

    code = "METODE_BAYAR_TIDAK_DIKENAL"


class CashReceivedTooHighError(CheckoutError):
    """Uang diterima jauh di atas totalnya, biasanya barcode yang ter-scan ke kolom uang (SPEC 4.2)."""

    code = "UANG_DITERIMA_TIDAK_WAJAR"


class ShiftRequiredError(CheckoutError):
    """Yang login belum membuka shift, jadi penjualannya tidak punya laci (SPEC 4.3)."""

    status_code = 409
    code = "SHIFT_BELUM_DIBUKA"


class ShiftBranchMismatchError(CheckoutError):
    """Penjualan untuk cabang lain dari cabang shift yang sedang terbuka."""

    status_code = 409
    code = "SHIFT_CABANG_LAIN"


class BranchMismatchError(CheckoutError):
    """`branch_id` kiriman client bukan cabang milik `store_nbr` transaksi."""

    code = "CABANG_TIDAK_SESUAI"


class ClientTxnIdReusedError(CheckoutError):
    """
    `client_txn_id` sudah tercatat untuk penjualan lain (barang, jumlah, diskon,
    cabang, atau metode bayar berbeda). Penjualan baru tidak dicatat; detail berisi id
    dan total transaksi yang tersimpan kalau transaksinya di cabang yang sama.
    """

    status_code = 409
    code = "TRANSAKSI_SUDAH_TERCATAT"


class TransactionNotFoundError(CheckoutError):
    status_code = 404
    code = "TRANSAKSI_TIDAK_DITEMUKAN"


class TransactionAccessDeniedError(CheckoutError):
    """Selain admin/owner hanya boleh membuka penjualannya sendiri."""

    status_code = 403
    code = "AKSES_TRANSAKSI_DITOLAK"


# --- Diskon dengan persetujuan atasan (SPEC 4.1) ---
# Tidak ada yang memakai 401: frontend mengeluarkan pengguna yang login saat menerima
# 401, padahal yang salah di sini PIN atasan, bukan sesi kasirnya.


class DiscountEmptyError(CheckoutError):
    """Minta persetujuan tanpa satu pun diskon."""

    code = "DISKON_KOSONG"


class DiscountApprovalRequiredError(CheckoutError):
    """Penjualan berdiskon dari pengguna yang tidak boleh memberi diskon, tanpa kode persetujuan."""

    status_code = 403
    code = "DISKON_BUTUH_PERSETUJUAN"


class DiscountOfflineError(CheckoutError):
    """Penjualan offline tidak boleh membawa diskon: persetujuannya butuh server."""

    code = "DISKON_BUTUH_KONEKSI"


class DiscountApprovalInvalidError(CheckoutError):
    """Kode tidak dikenal, sudah dipakai, lewat 5 menit, atau milik kasir atau cabang lain."""

    status_code = 409
    code = "PERSETUJUAN_TIDAK_BERLAKU"


class DiscountApprovalMismatchError(CheckoutError):
    """Barang, jumlah, diskon, atau totalnya (harga berubah) berbeda dari yang disetujui atasan."""

    status_code = 409
    code = "PERSETUJUAN_TIDAK_COCOK"


# --- Refund (SPEC 4.4) ---


class RefundApprovalRequiredError(CheckoutError):
    """Refund dari selain admin/owner tanpa username dan PIN atasan."""

    status_code = 403
    code = "REFUND_BUTUH_PERSETUJUAN"


class RefundExpiredError(CheckoutError):
    status_code = 409
    code = "REFUND_LEWAT_WAKTU"


class RefundItemUnknownError(CheckoutError):
    code = "BARANG_BUKAN_DARI_TRANSAKSI"


class RefundQuantityError(CheckoutError):
    """Jumlahnya melebihi yang dibeli dan belum kembali."""

    status_code = 409
    code = "REFUND_MELEBIHI_PEMBELIAN"


class RefundTotalMismatchError(CheckoutError):
    """Totalnya berbeda dari yang dilihat atasan, misalnya karena sebagian baru saja di-refund."""

    status_code = 409
    code = "REFUND_BERUBAH"


class RefundIdReusedError(CheckoutError):
    status_code = 409
    code = "REFUND_SUDAH_TERCATAT"


# --- PIN atasan, dipakai diskon dan refund ---


class ApproverRejectedError(CheckoutError):
    """Username atau PIN atasan salah, atau akunnya nonaktif (sengaja tidak dibedakan)."""

    status_code = 403
    code = "PENYETUJU_DITOLAK"


class ApproverNotAllowedError(CheckoutError):
    """PIN benar, tetapi perannya tidak boleh menyetujui di cabang ini."""

    status_code = 403
    code = "PENYETUJU_TIDAK_BERHAK"


class ApproverLockedError(CheckoutError):
    """Terlalu banyak PIN salah untuk username atasan ini (batas yang sama dengan halaman Masuk)."""

    status_code = 429
    code = "PENYETUJU_TERKUNCI"
    headers = {"Retry-After": str(LOGIN_FAILURE_WINDOW_MINUTES * 60)}

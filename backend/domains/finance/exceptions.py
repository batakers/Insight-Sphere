"""Error shift dan kas dengan kode stabil untuk UI (`detail.code`)."""
from typing import Any


class ShiftError(ValueError):
    status_code = 409
    code = "SHIFT_TIDAK_VALID"

    def __init__(self, message: str, **extra: Any) -> None:
        super().__init__(message)
        self.message = message
        self.extra = extra

    def to_detail(self) -> dict:
        return {"code": self.code, "message": self.message, **self.extra}


class ShiftNotFoundError(ShiftError):
    status_code = 404
    code = "SHIFT_TIDAK_DITEMUKAN"


class ShiftBranchError(ShiftError):
    """Shift dibuka tanpa cabang, atau di cabang yang tidak ada atau tidak aktif."""

    status_code = 400
    code = "CABANG_TIDAK_BISA_DIPAKAI"


class ShiftAlreadyOpenError(ShiftError):
    """Satu orang hanya punya satu shift terbuka."""

    code = "SHIFT_SUDAH_BUKA"


class ShiftClosedError(ShiftError):
    """Shift yang sudah ditutup tidak berubah lagi."""

    code = "SHIFT_SUDAH_DITUTUP"


class ShiftStillOpenError(ShiftError):
    code = "SHIFT_MASIH_BUKA"


class ShiftNotCountedError(ShiftError):
    """Uang belum dihitung, atau ada uang masuk atau keluar setelah hitungan terakhir."""

    code = "UANG_BELUM_DIHITUNG"


class NoteRequiredError(ShiftError):
    status_code = 400
    code = "CATATAN_WAJIB"


class PettyCashIdReusedError(ShiftError):
    """`client_id` sudah dipakai catatan kas kecil lain, jadi kiriman ini tidak dicatat."""

    code = "CATATAN_SUDAH_DIPAKAI"

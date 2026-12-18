"""Jam resmi aplikasi: WIB (Asia/Jakarta)."""
from datetime import datetime, timedelta, timezone

# Jakarta tidak memakai DST, jadi offset tetap +07:00 cukup dan tidak butuh paket tzdata (Windows).
WIB = timezone(timedelta(hours=7), "WIB")


def now_wib() -> datetime:
    """Waktu sekarang (aware) dalam WIB."""
    return datetime.now(WIB)

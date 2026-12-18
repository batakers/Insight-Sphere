"""Jam resmi aplikasi: WIB (Asia/Jakarta)."""
from datetime import date, datetime, timedelta, timezone

# Jakarta tidak memakai DST, jadi offset tetap +07:00 cukup dan tidak butuh paket tzdata (Windows).
WIB = timezone(timedelta(hours=7), "WIB")


def now_wib() -> datetime:
    """Waktu sekarang (aware) dalam WIB."""
    return datetime.now(WIB)


def today_wib() -> date:
    """Tanggal hari ini menurut WIB. Dipanggil lewat `clock.today_wib()` agar test bisa membekukan `now_wib`."""
    return now_wib().date()

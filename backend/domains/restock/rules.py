"""Hitungan saran beli (SPEC 4.7). Murni hitungan, tanpa database."""
from dataclasses import dataclass
from datetime import date
from typing import Optional

WINDOW_DAYS = 28
COVER_DAYS = 14
FEWEST_DAYS = 7


@dataclass(frozen=True)
class Advice:
    two_weeks: int  # penjualan 2 minggu, dibulatkan ke atas
    needed: int  # two_weeks + minimum - stok
    quantity: int  # needed, dibulatkan ke atas per dus
    weekly_average: float
    days_left: Optional[int]  # None = tidak terjual, jadi tidak bisa diperkirakan


def _up(amount: int, step: int) -> int:
    return -(-amount // step)


def sales_days(first_stock: date, today: date) -> int:
    """Berapa hari penjualannya dihitung: 4 minggu, atau sejak stok pertama untuk barang baru."""
    return min(WINDOW_DAYS, max(FEWEST_DAYS, (today - first_stock).days))


def two_week_sales(sold: int, days: int) -> int:
    """Penjualan 2 minggu dari `sold` barang dalam `days` hari, dibulatkan ke atas."""
    return _up(sold * COVER_DAYS, days)


def advise(*, sold: int, days: int, stock: int, minimum: int, pack_size: Optional[int]) -> Optional[Advice]:
    """`sold`: yang terjual dalam `days` hari setelah refund. None kalau stoknya masih cukup."""
    two_weeks = two_week_sales(sold, days)
    needed = two_weeks + minimum - stock
    if needed <= 0:
        return None
    pack = pack_size or 1
    return Advice(
        two_weeks=two_weeks,
        needed=needed,
        quantity=_up(needed, pack) * pack,
        weekly_average=round(sold * 7 / days, 1),
        days_left=0 if stock <= 0 else stock * days // sold if sold else None,
    )

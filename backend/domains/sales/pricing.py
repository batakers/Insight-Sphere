"""
Hitungan harga dan diskon penjualan (SPEC 4.1). Murni hitungan, tanpa database.

Urutannya: diskon per barang dulu, lalu diskon transaksi dari sisanya. Setiap nilai
dibulatkan ke rupiah terdekat (setengah ke atas), jadi semua hitungan bilangan bulat.
"""
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Iterable, Optional
from uuid import UUID


@dataclass(frozen=True)
class PricedItem:
    """Item keranjang dengan harga satuan dari tabel `products` (bukan dari client)."""

    product_id: UUID
    quantity: int
    unit_price: float
    discount_pct: float = 0.0
    unit_cost: Optional[float] = None
    is_service: bool = False


@dataclass(frozen=True)
class SaleLine:
    """Satu baris penjualan. `subtotal` adalah uang yang dibayar untuk baris ini."""

    product_id: UUID
    quantity: int
    unit_price_at_time: float
    discount_pct: float
    discount_amount: int
    transaction_discount_amount: int
    subtotal: int
    unit_cost: Optional[float] = None  # harga modal saat terjual; None = belum diisi


@dataclass(frozen=True)
class PricedSale:
    lines: list[SaleLine]
    discount_pct: float
    subtotal_amount: int
    discount_amount: int
    total_amount: int


def _round_rupiah(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _percent_of(amount: int, pct: float) -> int:
    return _round_rupiah(Decimal(amount) * Decimal(str(pct)) / 100)


def _split(amount: int, weights: list[int]) -> list[int]:
    """
    Bagi `amount` sebanding `weights` tanpa sisa: jumlah hasilnya tepat `amount`, dan
    tidak ada bagian yang melebihi bobotnya selama `amount` <= jumlah bobot.
    """
    total = sum(weights)
    if total == 0:
        return [0] * len(weights)
    shares, running, given = [], 0, 0
    for weight in weights:
        running += weight
        cumulative = amount * running // total
        shares.append(cumulative - given)
        given = cumulative
    return shares


def tier_price(base_price: float, tiers: Iterable[tuple[int, float]], quantity: int) -> float:
    """
    Harga satuan layanan untuk `quantity` (SPEC 4.8): tingkat tertinggi yang tercapai
    berlaku untuk semua jumlah di baris itu. `tiers`: (jumlah minimum, harga).
    """
    reached = [(minimum, price) for minimum, price in tiers if quantity >= minimum]
    return max(reached)[1] if reached else base_price


def refund_amount(subtotal: float, quantity: int, already: int, returned: int) -> int:
    """
    Uang kembali untuk `returned` barang dari baris berisi `quantity` barang seharga
    `subtotal` (setelah diskon), kalau `already` barang sudah kembali. Dihitung dari
    selisih kumulatif, jadi refund sedikit demi sedikit tepat sama dengan yang dibayar.
    """
    def paid_for(count: int) -> int:
        return _round_rupiah(Decimal(str(subtotal)) * count / quantity)

    return paid_for(already + returned) - paid_for(already)


def price_sale(items: Iterable[PricedItem], discount_pct: float) -> PricedSale:
    """Hitung nilai diskon tiap barang, bagian diskon transaksinya, dan total yang dibayar."""
    items = list(items)
    gross = [_round_rupiah(Decimal(str(item.unit_price)) * item.quantity) for item in items]
    item_discounts = [_percent_of(amount, item.discount_pct) for amount, item in zip(gross, items)]
    after_items = [amount - discount for amount, discount in zip(gross, item_discounts)]
    transaction_discount = _percent_of(sum(after_items), discount_pct)
    shares = _split(transaction_discount, after_items)
    lines = [
        SaleLine(
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price_at_time=item.unit_price,
            discount_pct=item.discount_pct,
            discount_amount=item_discount,
            transaction_discount_amount=share,
            subtotal=net - share,
            unit_cost=item.unit_cost,
        )
        for item, item_discount, net, share in zip(items, item_discounts, after_items, shares)
    ]
    subtotal_amount = sum(gross)
    discount_amount = sum(item_discounts) + transaction_discount
    return PricedSale(
        lines=lines,
        discount_pct=discount_pct,
        subtotal_amount=subtotal_amount,
        discount_amount=discount_amount,
        total_amount=subtotal_amount - discount_amount,
    )

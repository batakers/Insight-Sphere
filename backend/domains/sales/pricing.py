"""
Hitungan harga, promo, dan diskon penjualan (SPEC 4.1). Murni hitungan, tanpa database.

Urutannya: promo per satuan, diskon per barang, lalu diskon transaksi dari sisanya. Setiap nilai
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
    work_minutes: Optional[int] = None  # lama kerja layanan, untuk antrian
    promo_id: Optional[UUID] = None
    promo_unit: int = 0  # potongan promo per satuan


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
    promo_id: Optional[UUID] = None
    promo_amount: int = 0


@dataclass(frozen=True)
class PricedSale:
    lines: list[SaleLine]
    discount_pct: float
    subtotal_amount: int
    promo_amount: int
    discount_amount: int
    total_amount: int


@dataclass(frozen=True)
class PromoRule:
    """Promo yang sedang berjalan. `value`: persen, atau rupiah per satuan."""

    id: UUID
    kind: str
    value: float
    product_ids: frozenset[UUID]
    categories: frozenset[str]


def _round_rupiah(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _percent_of(amount: float, pct: float) -> int:
    return _round_rupiah(Decimal(str(amount)) * Decimal(str(pct)) / 100)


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


def best_promo(
    rules: Iterable[PromoRule], product_id: UUID, category: str, unit_price: float
) -> tuple[Optional[UUID], int]:
    """
    Promo dengan potongan per satuan terbesar (SPEC 4.8: tidak bertumpuk), paling banyak
    seharga barangnya. `(None, 0)` kalau tidak ada yang berlaku.
    """
    best: tuple[Optional[UUID], int] = (None, 0)
    for rule in rules:
        if product_id not in rule.product_ids and category not in rule.categories:
            continue
        cut = _percent_of(unit_price, rule.value) if rule.kind == "percent" else int(rule.value)
        cut = min(cut, int(unit_price))
        if cut > best[1]:
            best = (rule.id, cut)
    return best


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
    """Hitung promo dan diskon tiap barang, bagian diskon transaksinya, dan total yang dibayar."""
    items = list(items)
    gross = [_round_rupiah(Decimal(str(item.unit_price)) * item.quantity) for item in items]
    promos = [item.promo_unit * item.quantity for item in items]
    after_promo = [amount - promo for amount, promo in zip(gross, promos)]
    item_discounts = [_percent_of(amount, item.discount_pct) for amount, item in zip(after_promo, items)]
    after_items = [amount - discount for amount, discount in zip(after_promo, item_discounts)]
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
            promo_id=item.promo_id,
            promo_amount=promo,
        )
        for item, promo, item_discount, net, share in zip(items, promos, item_discounts, after_items, shares)
    ]
    subtotal_amount = sum(gross)
    promo_amount = sum(promos)
    discount_amount = sum(item_discounts) + transaction_discount
    return PricedSale(
        lines=lines,
        discount_pct=discount_pct,
        subtotal_amount=subtotal_amount,
        promo_amount=promo_amount,
        discount_amount=discount_amount,
        total_amount=subtotal_amount - promo_amount - discount_amount,
    )

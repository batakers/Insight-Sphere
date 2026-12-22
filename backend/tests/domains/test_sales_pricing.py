"""Hitungan diskon (SPEC 4.1): per barang dulu, lalu diskon transaksi dari sisanya, bulat rupiah."""
import uuid

import pytest

from domains.sales.pricing import PricedItem, price_sale


def _item(unit_price, quantity=1, discount_pct=0.0):
    return PricedItem(product_id=uuid.uuid4(), quantity=quantity, unit_price=unit_price, discount_pct=discount_pct)


def test_sale_without_discount_keeps_the_full_total():
    sale = price_sale([_item(5_000.0, 2), _item(7_500.0)], discount_pct=0)

    assert (sale.subtotal_amount, sale.discount_amount, sale.total_amount) == (17_500, 0, 17_500)
    assert [line.subtotal for line in sale.lines] == [10_000, 7_500]


def test_item_discount_only_lowers_its_own_line():
    sale = price_sale([_item(10_000.0, 2, discount_pct=25), _item(5_000.0)], discount_pct=0)

    first, second = sale.lines
    assert (first.discount_amount, first.subtotal) == (5_000, 15_000)
    assert (second.discount_amount, second.subtotal) == (0, 5_000)
    assert (sale.subtotal_amount, sale.discount_amount, sale.total_amount) == (25_000, 5_000, 20_000)


def test_transaction_discount_is_taken_from_what_is_left_after_item_discounts():
    # 100.000 - 50% barang pertama (25.000) = 75.000; 10% dari 75.000 = 7.500.
    sale = price_sale([_item(50_000.0, discount_pct=50), _item(50_000.0)], discount_pct=10)

    assert sale.subtotal_amount == 100_000
    assert sale.discount_amount == 32_500
    assert sale.total_amount == 67_500
    assert [line.discount_amount for line in sale.lines] == [25_000, 0]
    assert [line.transaction_discount_amount for line in sale.lines] == [2_500, 5_000]


def test_discount_amounts_are_rounded_half_up_to_whole_rupiah():
    # 12,5% dari 1.500 = 187,5 -> 188.
    sale = price_sale([_item(1_500.0, discount_pct=12.5)], discount_pct=0)

    assert (sale.discount_amount, sale.total_amount) == (188, 1_312)


@pytest.mark.parametrize("discount_pct", [0.01, 7.77, 10, 33.33, 50, 66.67, 99.99, 100])
def test_line_subtotals_always_add_up_to_the_paid_total(discount_pct):
    # Laporan terlaris dan refund memakai subtotal barang, jadi jumlahnya harus sama dengan total yang dibayar.
    items = [_item(333.0), _item(1_001.0, 3, discount_pct=33.33), _item(1.0), _item(7.0, 11, discount_pct=100)]

    sale = price_sale(items, discount_pct=discount_pct)

    assert sum(line.subtotal for line in sale.lines) == sale.total_amount
    assert sale.subtotal_amount - sale.discount_amount == sale.total_amount
    assert all(line.subtotal >= 0 for line in sale.lines)
    assert all(line.transaction_discount_amount >= 0 for line in sale.lines)


def test_full_discount_makes_the_sale_free():
    sale = price_sale([_item(3_333.0, 3), _item(501.0)], discount_pct=100)

    assert sale.total_amount == 0
    assert sale.discount_amount == sale.subtotal_amount == 10_500


def test_fractional_prices_are_recorded_in_whole_rupiah():
    sale = price_sale([_item(1_000.4, 3)], discount_pct=0)

    assert sale.total_amount == 3_001

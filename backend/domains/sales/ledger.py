"""
Baris omzet: setiap penjualan menambah, setiap refund mengurangi di hari refundnya (SPEC 4.4).

Semua laporan omzet membaca dari sini, bukan langsung dari `transactions`, supaya angkanya
selalu sama di Beranda, Laporan, Riwayat, dan unduhan. Tanggal dan jamnya sudah WIB.
"""
from sqlalchemy import literal, select, union_all

from domains.sales.models import Refund, RefundItem, Transaction, TransactionItem

# Satu baris per penjualan atau refund. `sales` 1 untuk penjualan dan 0 untuk refund, jadi
# jumlah transaksi tidak berkurang karena refund.
revenue = union_all(
    select(
        Transaction.store_nbr, Transaction.date, Transaction.time, Transaction.payment_method,
        Transaction.total_amount.label("amount"), literal(1).label("sales"),
    ),
    select(
        Refund.store_nbr, Refund.date, Refund.time, Refund.payment_method,
        (-Refund.total_amount).label("amount"), literal(0).label("sales"),
    ),
).subquery("revenue")

# Sama, tetapi per barang; `quantity` minus untuk barang yang kembali.
item_revenue = union_all(
    select(
        Transaction.store_nbr, Transaction.date, Transaction.time, TransactionItem.product_id,
        TransactionItem.quantity, TransactionItem.subtotal.label("amount"),
    ).join(TransactionItem, TransactionItem.transaction_id == Transaction.id),
    select(
        Refund.store_nbr, Refund.date, Refund.time, TransactionItem.product_id,
        (-RefundItem.quantity).label("quantity"), (-RefundItem.amount).label("amount"),
    )
    .join(RefundItem, RefundItem.refund_id == Refund.id)
    .join(TransactionItem, TransactionItem.id == RefundItem.transaction_item_id),
).subquery("item_revenue")

"""Pembuat data test bersama."""
from domains.branches.models import Branch
from domains.dataset.models import Store


def add_branch(db_session, store_nbr: int, **overrides) -> Branch:
    """Cabang operasional untuk `store_nbr` (dipakai ulang kalau sudah ada).

    Stok, transaksi, sesi kas, user, undangan, export, dan audit merujuk
    `branches.store_nbr` (FK), jadi test yang membuat baris itu butuh cabangnya.
    `ml_store_nbr` diisi `store_nbr` kalau baris `stores`-nya ada.
    """
    db_session.flush()  # baris stores yang dirujuk ml_store_nbr harus tersimpan lebih dulu
    existing = db_session.query(Branch).filter(Branch.store_nbr == store_nbr).first()
    if existing:
        return existing
    has_store = db_session.query(Store.id).filter(Store.store_nbr == store_nbr).first() is not None
    values = {
        "store_nbr": store_nbr,
        "branch_code": f"TEST-{store_nbr}",
        "name": f"Cabang {store_nbr}",
        "address": "-",
        "ml_store_nbr": store_nbr if has_store else None,
    }
    values.update(overrides)
    branch = Branch(**values)
    db_session.add(branch)
    db_session.flush()
    return branch


def add_sale_today(db_session, store_nbr: int, amount: float, product=None, quantity: int = 1):
    """Transaksi hari ini (UTC) di cabang `store_nbr`, tanpa `branch_id` (cabang tanpa baris stores)."""
    from datetime import datetime, timezone

    from domains.sales.models import Transaction, TransactionItem

    now = datetime.now(timezone.utc)
    transaction = Transaction(
        branch_id=None,
        store_nbr=store_nbr,
        date=now.date(),
        time=now.time(),
        total_amount=amount,
        payment_method="CASH",
    )
    db_session.add(transaction)
    db_session.flush()
    if product is not None:
        db_session.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=product.id,
                quantity=quantity,
                unit_price_at_time=amount / quantity,
                subtotal=amount,
            )
        )
        db_session.flush()
    return transaction

"""Branches jadi master cabang: store_nbr sebagai kunci (PR 2a, Opsi A)

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-17 01:00:00.000000

Lihat docs/superpowers/specs/2026-12-17-satu-identitas-cabang-design.md (Opsi A).

- `transactions.store_nbr` (NOT NULL, FK `branches.store_nbr`), diisi dari
  `stores.store_nbr` lewat `transactions.branch_id = stores.id`. Migrasi berhenti
  kalau ada transaksi yang tidak bisa dipetakan.
- `cash_sessions.store_nbr` (nullable, FK `branches.store_nbr`), diisi dari UUID
  palsu frontend (`00000000-0000-0000-0000-NNNNNNNNNNNN`) atau dari `stores.id`.
  Frontend memakai `storeNbr ?? 1`, jadi sesi kas admin (tanpa toko) masuk cabang 1.
- Baris `branches` dibuat untuk setiap `store_nbr` yang belum punya cabang:
  aktif kalau dipakai stok, transaksi, atau sesi kas; nonaktif (untuk ditinjau
  admin) kalau hanya dipakai user atau undangan. Nomor <= 0 dari user/undangan
  dilewati, dan filter export laporan tidak dianggap cabang.
- `branches.ml_store_nbr` (FK `stores.store_nbr`) diisi otomatis kalau nomor
  cabang ada di data Kaggle.
- FK `inventory.store_nbr` pindah dari `stores` ke `branches`.

Idempotent: pada database kosong revisi awal membuat skema langsung dari model
terbaru, jadi setiap langkah memeriksa kondisi skema lebih dulu. Downgrade
mengembalikan skema lama, tetapi baris `branches` hasil backfill dibiarkan.
"""
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f6a7b8c9d0e1"
down_revision: Union[str, Sequence[str], None] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PSEUDO_STORE_ID_PATTERN = "^00000000-0000-0000-0000-[0-9]{12}$"

# (tabel, kolom, nama FK, target, ondelete)
BRANCH_FOREIGN_KEYS = (
    ("inventory", "store_nbr", "fk_inventory_store_nbr_branches", "branches", None),
    ("transactions", "store_nbr", "fk_transactions_store_nbr_branches", "branches", None),
    ("cash_sessions", "store_nbr", "fk_cash_sessions_store_nbr_branches", "branches", None),
    ("branches", "ml_store_nbr", "fk_branches_ml_store_nbr_stores", "stores", "SET NULL"),
)

# Dirujuk FK di revisi ini: cabangnya dibuat aktif.
ACTIVE_STORE_SOURCES = (
    ("inventory", "store_nbr"),
    ("transactions", "store_nbr"),
    ("cash_sessions", "store_nbr"),
)
# Angka yang diketik bebas (belum divalidasi): cabangnya dibuat nonaktif untuk ditinjau.
REVIEW_STORE_SOURCES = (
    ("users", "store_nbr"),
    ("user_invites", "store_nbr"),
)


def _inspector() -> sa.engine.reflection.Inspector:
    return sa.inspect(op.get_bind())


def _has_column(table: str, column: str) -> bool:
    return column in {col["name"] for col in _inspector().get_columns(table)}


def _foreign_keys(table: str, column: str) -> list[dict]:
    return [fk for fk in _inspector().get_foreign_keys(table) if fk["constrained_columns"] == [column]]


def _ensure_column(table: str, column: str) -> None:
    if not _has_column(table, column):
        op.add_column(table, sa.Column(column, sa.Integer(), nullable=True))


def _ensure_index(table: str, column: str) -> None:
    name = f"ix_{table}_{column}"
    if name not in {index["name"] for index in _inspector().get_indexes(table)}:
        op.create_index(name, table, [column], unique=False)


def _ensure_foreign_key(table: str, column: str, name: str, target: str, ondelete: str | None) -> None:
    """Pastikan `table.column` hanya merujuk `target.store_nbr`; FK ke tabel lain dibuang."""
    existing = _foreign_keys(table, column)
    for fk in existing:
        if fk["referred_table"] != target:
            op.drop_constraint(fk["name"], table, type_="foreignkey")
    if not any(fk["referred_table"] == target for fk in existing):
        op.create_foreign_key(name, table, target, [column], ["store_nbr"], ondelete=ondelete)


def _backfill_transactions(bind) -> None:
    bind.execute(
        sa.text(
            "UPDATE transactions t SET store_nbr = s.store_nbr "
            "FROM stores s WHERE t.store_nbr IS NULL AND s.id = t.branch_id"
        )
    )
    unmapped = bind.execute(sa.text("SELECT count(*) FROM transactions WHERE store_nbr IS NULL")).scalar_one()
    if unmapped:
        raise RuntimeError(
            f"{unmapped} baris transactions.branch_id tidak cocok dengan stores.id mana pun, "
            "jadi transactions.store_nbr tidak bisa diisi. Perbaiki atau hapus baris itu dulu "
            "(lihat query di lampiran docs/superpowers/specs/2026-12-17-satu-identitas-cabang-design.md)."
        )


def _backfill_cash_sessions(bind) -> None:
    # CASE menjamin CAST hanya dievaluasi untuk UUID palsu (urutan WHERE tidak dijamin SQL).
    pseudo_store_nbr = (
        "CASE WHEN store_id::text ~ :pattern THEN CAST(right(store_id::text, 12) AS bigint) END"
    )
    bind.execute(
        sa.text(
            f"UPDATE cash_sessions SET store_nbr = {pseudo_store_nbr} "
            f"WHERE store_nbr IS NULL AND {pseudo_store_nbr} BETWEEN 1 AND 2147483647"
        ),
        {"pattern": PSEUDO_STORE_ID_PATTERN},
    )
    bind.execute(
        sa.text(
            "UPDATE cash_sessions c SET store_nbr = s.store_nbr "
            "FROM stores s WHERE c.store_nbr IS NULL AND s.id = c.store_id"
        )
    )
    unmapped = bind.execute(sa.text("SELECT count(*) FROM cash_sessions WHERE store_nbr IS NULL")).scalar_one()
    if unmapped:
        print(f"[f6a7b8c9d0e1] {unmapped} cash_sessions tanpa store_nbr (store_id tidak dikenali); dibiarkan NULL.")


def _missing_store_numbers(bind, sources, condition: str) -> list[int]:
    tables = set(_inspector().get_table_names())
    selects = [
        f"SELECT {column} AS store_nbr FROM {table} WHERE {column} IS NOT NULL{condition}"
        for table, column in sources
        if table in tables and _has_column(table, column)
    ]
    if not selects:
        return []
    return bind.execute(
        sa.text(
            "SELECT DISTINCT store_nbr FROM (" + " UNION ".join(selects) + ") used "
            "WHERE store_nbr NOT IN (SELECT store_nbr FROM branches) ORDER BY store_nbr"
        )
    ).scalars().all()


def _insert_branches(bind, store_numbers: list[int], *, active: bool) -> None:
    codes = set(bind.execute(sa.text("SELECT branch_code FROM branches")).scalars().all())
    for store_nbr in store_numbers:
        code, suffix = f"AUTO-{store_nbr}", 2
        while code in codes:
            code, suffix = f"AUTO-{store_nbr}-{suffix}", suffix + 1
        codes.add(code)
        bind.execute(
            sa.text(
                "INSERT INTO branches "
                "(id, created_at, updated_at, deleted_at, store_nbr, branch_code, name, address, is_active) "
                "VALUES (:id, now(), now(), CASE WHEN :active THEN NULL ELSE now() END, "
                ":store_nbr, :code, :name, '-', :active)"
            ),
            {
                "id": uuid.uuid4(),
                "store_nbr": store_nbr,
                "code": code,
                "name": f"Cabang {store_nbr}",
                "active": active,
            },
        )


def _backfill_branches(bind) -> None:
    _insert_branches(bind, _missing_store_numbers(bind, ACTIVE_STORE_SOURCES, ""), active=True)
    review = _missing_store_numbers(bind, REVIEW_STORE_SOURCES, " AND store_nbr > 0")
    _insert_branches(bind, review, active=False)
    if review:
        print(f"[f6a7b8c9d0e1] Cabang nonaktif dibuat untuk ditinjau (hanya dipakai user/undangan): {review}")


def upgrade() -> None:
    bind = op.get_bind()

    for table, column in (("transactions", "store_nbr"), ("cash_sessions", "store_nbr"), ("branches", "ml_store_nbr")):
        _ensure_column(table, column)

    _backfill_transactions(bind)
    _backfill_cash_sessions(bind)
    _backfill_branches(bind)
    bind.execute(
        sa.text(
            "UPDATE branches b SET ml_store_nbr = b.store_nbr WHERE b.ml_store_nbr IS NULL "
            "AND EXISTS (SELECT 1 FROM stores s WHERE s.store_nbr = b.store_nbr)"
        )
    )

    op.alter_column("transactions", "store_nbr", existing_type=sa.Integer(), nullable=False)
    _ensure_index("transactions", "store_nbr")
    _ensure_index("cash_sessions", "store_nbr")
    for table, column, name, target, ondelete in BRANCH_FOREIGN_KEYS:
        _ensure_foreign_key(table, column, name, target, ondelete)


def downgrade() -> None:
    for table, column, _name, _target, _ondelete in BRANCH_FOREIGN_KEYS:
        if table != "inventory" and _has_column(table, column):
            for fk in _foreign_keys(table, column):
                op.drop_constraint(fk["name"], table, type_="foreignkey")

    for fk in _foreign_keys("inventory", "store_nbr"):
        if fk["referred_table"] == "branches":
            op.drop_constraint(fk["name"], "inventory", type_="foreignkey")
    if not any(fk["referred_table"] == "stores" for fk in _foreign_keys("inventory", "store_nbr")):
        # NOT VALID: stok cabang baru (tanpa baris stores) tidak menggagalkan downgrade.
        op.execute(
            "ALTER TABLE inventory ADD CONSTRAINT inventory_store_nbr_fkey "
            "FOREIGN KEY (store_nbr) REFERENCES stores (store_nbr) NOT VALID"
        )

    for table, column in (("transactions", "store_nbr"), ("cash_sessions", "store_nbr")):
        index = f"ix_{table}_{column}"
        if index in {idx["name"] for idx in _inspector().get_indexes(table)}:
            op.drop_index(index, table_name=table)
    for table, column in (("transactions", "store_nbr"), ("cash_sessions", "store_nbr"), ("branches", "ml_store_nbr")):
        if _has_column(table, column):
            op.drop_column(table, column)

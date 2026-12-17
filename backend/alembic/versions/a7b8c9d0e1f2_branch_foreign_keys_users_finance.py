"""FK cabang untuk user, undangan, export, audit; sesi kas wajib punya cabang (PR 2b, Opsi A)

Revision ID: a7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-12-17 02:00:00.000000

Lanjutan `f6a7b8c9d0e1`. Lihat
docs/superpowers/specs/2026-12-17-satu-identitas-cabang-design.md (bagian 8, PR 2b).

Backfill diulang untuk data yang ditulis setelah PR 2a, lalu:
- `users.store_nbr` dan `user_invites.store_nbr` <= 0 dikosongkan (bukan nomor cabang).
- `cash_sessions.store_nbr` yang masih NULL diisi dari UUID palsu, `stores.id`, atau
  toko kasirnya (`users.store_nbr`). Migrasi berhenti kalau masih ada yang kosong,
  lalu kolom dijadikan NOT NULL.
- Cabang dibuat untuk nomor yang belum punya cabang: aktif kalau dipakai stok,
  transaksi, atau sesi kas; nonaktif (ditinjau admin) kalau hanya dipakai user,
  undangan, atau audit.
- `report_exports.store_nbr` yang tidak dikenal dikosongkan (hanya filter export).
- FK `users`, `user_invites`, `report_exports` ke `branches.store_nbr`; FK
  `audit_events.store_nbr` pindah dari `stores` ke `branches`.
- `transactions.branch_id` boleh NULL: cabang baru tidak punya baris `stores`.
- `cash_sessions.store_id` (UUID palsu lama) boleh NULL: cabang sesi kas kini `store_nbr`.

Idempotent seperti `f6a7b8c9d0e1` (database kosong dibuat dari model terbaru).
"""
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PSEUDO_STORE_ID_PATTERN = "^00000000-0000-0000-0000-[0-9]{12}$"

# (tabel, nama FK) — semuanya kolom `store_nbr` ke `branches.store_nbr`.
BRANCH_FOREIGN_KEYS = (
    ("users", "fk_users_store_nbr_branches"),
    ("user_invites", "fk_user_invites_store_nbr_branches"),
    ("report_exports", "fk_report_exports_store_nbr_branches"),
    ("audit_events", "fk_audit_events_store_nbr_branches"),
)
ACTIVE_STORE_SOURCES = ("inventory", "transactions", "cash_sessions")
REVIEW_STORE_SOURCES = ("users", "user_invites", "audit_events")


def _inspector() -> sa.engine.reflection.Inspector:
    return sa.inspect(op.get_bind())


def _foreign_keys(table: str, column: str = "store_nbr") -> list[dict]:
    return [fk for fk in _inspector().get_foreign_keys(table) if fk["constrained_columns"] == [column]]


def _is_nullable(table: str, column: str) -> bool:
    return next(col["nullable"] for col in _inspector().get_columns(table) if col["name"] == column)


# Nomor cabang tiap sesi kas yang store_nbr-nya NULL, dengan urutan prioritas:
# UUID palsu frontend, lalu stores.id, lalu toko kasirnya (users.store_nbr).
CASH_SESSION_STORE_SQL = """
    SELECT c.id, COALESCE(
        CASE WHEN c.store_id::text ~ :pattern THEN
            CASE WHEN CAST(right(c.store_id::text, 12) AS bigint) BETWEEN 1 AND 2147483647
                THEN CAST(right(c.store_id::text, 12) AS integer) END
        END,
        s.store_nbr,
        u.store_nbr
    ) AS store_nbr
    FROM cash_sessions c
    LEFT JOIN stores s ON s.id = c.store_id
    LEFT JOIN users u ON u.id = c.cashier_id
    WHERE c.store_nbr IS NULL
"""


def _backfill_cash_sessions(bind) -> None:
    params = {"pattern": PSEUDO_STORE_ID_PATTERN}
    store_numbers = bind.execute(
        sa.text(
            f"SELECT DISTINCT store_nbr FROM ({CASH_SESSION_STORE_SQL}) mapped "
            "WHERE store_nbr IS NOT NULL AND store_nbr NOT IN (SELECT store_nbr FROM branches) "
            "ORDER BY store_nbr"
        ),
        params,
    ).scalars().all()
    # FK cash_sessions.store_nbr -> branches sudah ada sejak f6a7b8c9d0e1: cabang dulu, baru isi.
    _insert_branches(bind, store_numbers, active=True)
    bind.execute(
        sa.text(
            f"UPDATE cash_sessions c SET store_nbr = mapped.store_nbr FROM ({CASH_SESSION_STORE_SQL}) mapped "
            "WHERE c.id = mapped.id AND mapped.store_nbr IS NOT NULL"
        ),
        params,
    )
    unmapped = bind.execute(sa.text("SELECT count(*) FROM cash_sessions WHERE store_nbr IS NULL")).scalar_one()
    if unmapped:
        raise RuntimeError(
            f"{unmapped} baris cash_sessions tidak bisa dipetakan ke cabang (store_id tidak dikenal dan "
            "kasirnya tidak punya store_nbr), jadi cash_sessions.store_nbr tidak bisa dijadikan NOT NULL. "
            "Isi store_nbr baris itu secara manual atau hapus, lalu ulangi migrasi."
        )


def _missing_store_numbers(bind, tables, condition: str) -> list[int]:
    selects = [f"SELECT store_nbr FROM {table} WHERE store_nbr IS NOT NULL{condition}" for table in tables]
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
            {"id": uuid.uuid4(), "store_nbr": store_nbr, "code": code, "name": f"Cabang {store_nbr}", "active": active},
        )


def upgrade() -> None:
    bind = op.get_bind()

    for table in ("users", "user_invites"):
        bind.execute(sa.text(f"UPDATE {table} SET store_nbr = NULL WHERE store_nbr <= 0"))
    _backfill_cash_sessions(bind)

    _insert_branches(bind, _missing_store_numbers(bind, ACTIVE_STORE_SOURCES, ""), active=True)
    review = _missing_store_numbers(bind, REVIEW_STORE_SOURCES, " AND store_nbr > 0")
    _insert_branches(bind, review, active=False)
    if review:
        print(f"[a7b8c9d0e1f2] Cabang nonaktif dibuat untuk ditinjau (hanya dipakai user/undangan/audit): {review}")
    bind.execute(
        sa.text(
            "UPDATE branches b SET ml_store_nbr = b.store_nbr WHERE b.ml_store_nbr IS NULL "
            "AND EXISTS (SELECT 1 FROM stores s WHERE s.store_nbr = b.store_nbr)"
        )
    )
    bind.execute(
        sa.text(
            "UPDATE report_exports SET store_nbr = NULL WHERE store_nbr IS NOT NULL "
            "AND store_nbr NOT IN (SELECT store_nbr FROM branches)"
        )
    )

    op.alter_column("cash_sessions", "store_nbr", existing_type=sa.Integer(), nullable=False)
    op.alter_column("cash_sessions", "store_id", existing_type=postgresql.UUID(as_uuid=True), nullable=True)
    op.alter_column("transactions", "branch_id", existing_type=postgresql.UUID(as_uuid=True), nullable=True)

    for table, name in BRANCH_FOREIGN_KEYS:
        existing = _foreign_keys(table)
        for fk in existing:
            if fk["referred_table"] != "branches":
                op.drop_constraint(fk["name"], table, type_="foreignkey")
        if not any(fk["referred_table"] == "branches" for fk in existing):
            op.create_foreign_key(name, table, "branches", ["store_nbr"], ["store_nbr"])


def downgrade() -> None:
    bind = op.get_bind()

    # Cek dulu sebelum mengubah apa pun: transaksi cabang tanpa baris stores akan kehilangan
    # cabangnya di f6a7b8c9d0e1 (kolom store_nbr dihapus di sana).
    unmapped = bind.execute(
        sa.text(
            "SELECT count(*) FROM transactions t WHERE t.branch_id IS NULL "
            "AND NOT EXISTS (SELECT 1 FROM stores s WHERE s.store_nbr = t.store_nbr)"
        )
    ).scalar_one()
    if unmapped:
        raise RuntimeError(
            f"{unmapped} transactions ada di cabang tanpa baris stores; downgrade akan menghapus "
            "cabangnya. Tambahkan baris stores untuk cabang itu dulu, atau jangan downgrade."
        )

    for table, _name in BRANCH_FOREIGN_KEYS:
        for fk in _foreign_keys(table):
            if fk["referred_table"] == "branches":
                op.drop_constraint(fk["name"], table, type_="foreignkey")
    if not any(fk["referred_table"] == "stores" for fk in _foreign_keys("audit_events")):
        # NOT VALID: audit cabang baru (tanpa baris stores) tidak menggagalkan downgrade.
        op.execute(
            "ALTER TABLE audit_events ADD CONSTRAINT audit_events_store_nbr_fkey "
            "FOREIGN KEY (store_nbr) REFERENCES stores (store_nbr) NOT VALID"
        )

    op.alter_column("cash_sessions", "store_nbr", existing_type=sa.Integer(), nullable=True)
    # Sesi kas baru tanpa store_id: isi UUID palsu dengan format frontend lama.
    bind.execute(
        sa.text(
            "UPDATE cash_sessions SET store_id = CAST("
            "'00000000-0000-0000-0000-' || lpad(store_nbr::text, 12, '0') AS uuid) "
            "WHERE store_id IS NULL AND store_nbr IS NOT NULL"
        )
    )
    if not bind.execute(sa.text("SELECT count(*) FROM cash_sessions WHERE store_id IS NULL")).scalar_one():
        op.alter_column("cash_sessions", "store_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)

    bind.execute(
        sa.text(
            "UPDATE transactions t SET branch_id = s.id "
            "FROM stores s WHERE t.branch_id IS NULL AND s.store_nbr = t.store_nbr"
        )
    )
    if _is_nullable("transactions", "branch_id"):
        op.alter_column("transactions", "branch_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)

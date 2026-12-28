"""
Riwayat 60 hari untuk toko contoh, dihitung di memori lalu dikembalikan sebagai baris tabel.

Setiap kejadian (kiriman, penjualan, refund, tutup shift) diproses urut waktu, jadi stok, uang laci,
dan omzetnya cocok satu sama lain. Harga dan promo memakai hitungan yang sama dengan kasir.
"""
import heapq
import random
import secrets
import uuid
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from itertools import count

from core.clock import WIB
from domains.branches.models import Branch
from domains.finance.models import CashSession, PettyCashTransaction
from domains.finance.service import calculate_expected_balance
from domains.identity.constants import ROLE_CASHIER, ROLE_INVENTORY_MANAGER, ROLE_OWNER
from domains.identity.demo import DEMO_ACCOUNTS
from domains.identity.models import User
from domains.inventory.models import Inventory, Product, StockMovement
from domains.inventory.service import FIRST_STOCK_REASON
from domains.promos.models import Promo, PromoBranch, PromoTarget
from domains.queue.models import READY, TAKEN, WAITING, WORKING, QueueEvent, QueueJob, QueueOrder
from domains.sales.models import Refund, RefundItem, Transaction, TransactionItem
from domains.sales.pricing import PricedItem, PromoRule, best_promo, price_sale, refund_amount, tier_price
from domains.services.models import ServicePriceTier
from domains.services.service import SERVICE_FAMILY
from scripts.demo.catalog import BRANCHES, CUSTOMERS, GOODS, SERVICES, STAFF, Goods, Service

DAYS = 60
OPENING_CASH = 200_000
SALES_PER_DAY = {1: 18, 2: 13, 3: 10}
WEEKDAY_FACTOR = (1.15, 1.0, 1.0, 1.05, 1.1, 0.9, 0.5)  # Senin sampai Minggu
RESTOCK_WEEKDAYS = (0, 3)

# Barang yang laris menjelang hari ini dan tidak diisi ulang, supaya kartu stok kritis berisi.
RUSH_DAYS = 14
SOLD_OUT = {1: "KRT-F4-70", 2: "MNM-TEH", 3: "TLS-SPIDOL"}
KEPT_LOW = 3  # barang kritis tidak pernah sampai habis
RUNNING_LOW = {1: ("TLS-PLP-H", "RKT-LAKBAN"), 2: ("KRT-A4-70", "MAP-AMPLOP"), 3: ("BUK-TULIS", "RKT-LEM")}

PETTY = (("Beli galon air", 22_000), ("Ongkos kirim dokumen", 15_000), ("Beli sabun dan tisu", 28_000))
SHIFT_NOTES = ("Salah memberi kembalian", "Uang receh kurang")
# (hari sebelum hari ini, dari cabang, ke cabang, SKU, jumlah)
TRANSFERS = ((12, 1, 3, "MAP-KERTAS", 20), (4, 2, 1, "TLS-PLP-B", 15))

NAMESPACE = uuid.UUID("6f1f7d3a-4c0e-4b7e-9f57-0d5b1c1e7a42")


def stable_id(name: str) -> uuid.UUID:
    """Id yang sama setiap kali data dibuat ulang, jadi tautan ke barang tetap terbuka."""
    return uuid.uuid5(NAMESPACE, name)


def _clock(hour: int, minute: int = 0) -> int:
    return (hour * 60 + minute) * 60


class DemoHistory:
    """Semua baris data contoh untuk `today`. Panggil `build()` sekali."""

    def __init__(self, today: date):
        self.today = today
        self.random = random.Random(26)
        self.rows: dict[str, list[dict]] = defaultdict(list)
        self.users = {name: stable_id(name) for name, *_ in STAFF}
        self.catalog = {item.sku: item for item in (*GOODS, *SERVICES)}
        self.stock = {(nbr, item.sku): 0 for nbr, *_ in BRANCHES for item in GOODS}
        self.moves: dict[tuple[int, str], int] = defaultdict(int)
        self.restocked: dict[tuple[int, str], date] = {}
        self.rules: list[tuple[PromoRule, datetime, datetime, set[int]]] = []
        self.shifts: dict[int, dict] = {}
        self.queue_numbers: dict[tuple[int, date], int] = defaultdict(int)
        self.events: list[tuple] = []
        self.order = count()

    # --- Alat kecil ---

    def _add(self, model, **values) -> uuid.UUID:
        row = {"id": uuid.uuid4(), **values}
        self.rows[model.__tablename__].append(row)
        return row["id"]

    def _at(self, day: date, second: int) -> datetime:
        """Waktu kejadian dalam UTC; mikrodetiknya menjaga urutan kejadian di detik yang sama."""
        moment = datetime.combine(day, time.min, WIB) + timedelta(seconds=second)
        return moment.astimezone(timezone.utc) + timedelta(microseconds=next(self.order) % 1_000_000)

    def _staff(self, role: str, store_nbr: int) -> list[str]:
        return [name for name, _full, user_role, nbr in STAFF if user_role == role and nbr == store_nbr]

    def _manager(self, store_nbr: int) -> uuid.UUID:
        return self.users[self._staff(ROLE_INVENTORY_MANAGER, store_nbr)[0]]

    def _plan(self, second: int, action, *args) -> None:
        heapq.heappush(self.events, (second, next(self.order), action, args))

    def _move(self, store_nbr: int, sku: str, change: int, at: datetime, **values) -> None:
        key = (store_nbr, sku)
        self.stock[key] += change
        self.moves[key] += 1
        self._add(
            StockMovement, inventory_id=stable_id(f"{sku}:{store_nbr}"), quantity=change,
            stock_after=self.stock[key], created_at=at, **{"reference_id": None, "source": "staff", **values},
        )

    # --- Master data ---

    def _add_people_and_places(self) -> None:
        for store_nbr, code, name, address in BRANCHES:
            self._add(
                Branch, store_nbr=store_nbr, branch_code=code, name=name, address=address,
                opening_time=time(7, 30), closing_time=time(20, 30), is_active=True,
            )
        # `pin_hash` diisi `reset.py`.
        for username, full_name, role, store_nbr in STAFF:
            self.rows[User.__tablename__].append({
                "id": self.users[username], "username": username, "full_name": full_name, "role": role,
                "store_nbr": store_nbr, "email": f"{username}@example.com", "is_active": True,
            })

    def _add_catalog(self) -> None:
        opened = self._at(self.today - timedelta(days=DAYS), _clock(6))
        for index, item in enumerate(self.catalog.values()):
            service = isinstance(item, Service)
            self.rows[Product.__tablename__].append({
                "id": stable_id(item.sku), "sku": item.sku, "barcode": None if service else _barcode(index),
                "name": item.name, "family": SERVICE_FAMILY if service else item.family, "category": item.category,
                "unit": item.unit, "base_price": float(item.price), "cost_price": float(item.cost),
                "is_active": True, "is_service": service, "pack_size": None if service else item.pack_size,
                "needs_waiting": service and item.work_minutes is not None,
                "work_minutes": item.work_minutes if service else None, "created_at": opened,
            })
            for minimum, price in item.tiers if service else ():
                self._add(ServicePriceTier, product_id=stable_id(item.sku), min_quantity=minimum, price=float(price))
        for store_nbr, sku in self.stock:
            self._move(
                store_nbr, sku, self.catalog[sku].target, opened, movement_type="IN", reason=FIRST_STOCK_REASON,
                performed_by=self._manager(store_nbr),
            )

    def _add_promos(self) -> None:
        """(nama, jenis, nilai, sasaran, SKU atau kategori, hari mulai, hari selesai, cabang; kosong = semua)"""
        promos = (
            ("Alat tulis diskon 10%", "percent", 10, "category", "Alat Tulis", -5, 10, ()),
            ("Kertas A4 hemat Rp 3.000", "amount", 3_000, "product", "KRT-A4-70", -2, 13, (1, 2)),
            ("Fotokopi warna diskon 15%", "percent", 15, "service", "FTK-WRN", -40, -33, ()),
            ("Jilid spiral hemat Rp 2.000", "amount", 2_000, "service", "JLD-SPR", 5, 13, ()),
        )
        for name, kind, value, target, what, first, last, stores in promos:
            starts, ends = (
                datetime.combine(self.today + timedelta(days=day), time.min, WIB).astimezone(timezone.utc)
                for day in (first, last)
            )
            promo_id = stable_id(name)
            by_category = target == "category"
            self.rows[Promo.__tablename__].append({
                "id": promo_id, "name": name, "kind": kind, "value": float(value), "target": target,
                "starts_at": starts, "ends_at": ends, "created_by": self.users[DEMO_ACCOUNTS[ROLE_OWNER]],
            })
            self._add(
                PromoTarget, promo_id=promo_id, product_id=None if by_category else stable_id(what),
                category=what if by_category else None,
            )
            for store_nbr in stores:
                self._add(PromoBranch, promo_id=promo_id, store_nbr=store_nbr)
            rule = PromoRule(
                promo_id, kind, float(value), frozenset() if by_category else frozenset({stable_id(what)}),
                frozenset({what}) if by_category else frozenset(),
            )
            self.rules.append((rule, starts, ends, set(stores)))

    # --- Kejadian ---

    def _open_shift(self, second: int, day: date, store_nbr: int, cashier: str) -> None:
        at = self._at(day, second)
        self.shifts[store_nbr] = {
            "id": uuid.uuid4(), "cashier_id": self.users[cashier], "store_nbr": store_nbr, "start_time": at,
            "created_at": at, "opening_balance": float(OPENING_CASH), "status": "open", "count_attempts": 0,
            **dict.fromkeys((
                "end_time", "expected_closing_balance", "actual_closing_balance", "difference", "counted_at",
                "first_difference", "last_blind_difference", "largest_shortage", "largest_overage",
                "first_counted_balance", "first_counted_difference",
                "difference_note", "checked_by", "checked_at",
            )),
            "cash_in": 0.0, "cash_out": 0.0, "refunds": 0.0,
        }

    def _petty(self, second: int, day: date, store_nbr: int) -> None:
        shift, (description, amount) = self.shifts[store_nbr], self.random.choice(PETTY)
        shift["cash_out"] += amount
        self._add(
            PettyCashTransaction, cash_session_id=shift["id"], amount=float(amount), description=description,
            type="expense", recorded_by=shift["cashier_id"], created_at=self._at(day, second),
        )

    def _close_shift(self, second: int, day: date, store_nbr: int) -> None:
        shift = self.shifts[store_nbr]
        at = self._at(day, second)
        difference = self.random.choice((-10_000, -5_000, -2_000, 2_000)) if self.random.random() < 0.07 else 0
        expected = calculate_expected_balance(
            shift["opening_balance"], shift["cash_in"], 0.0, shift["cash_out"], shift["refunds"]
        )
        checked = day < self.today - timedelta(days=2)
        shift.update(
            status="closed", end_time=at, counted_at=at, count_attempts=1, expected_closing_balance=expected,
            actual_closing_balance=expected + difference, difference=float(difference),
            first_difference=float(difference), last_blind_difference=float(difference),
            first_counted_balance=expected + difference, first_counted_difference=float(difference),
            difference_note=self.random.choice(SHIFT_NOTES) if difference else None,
            checked_by=self.users[DEMO_ACCOUNTS[ROLE_OWNER]] if checked else None,
            checked_at=self._at(day + timedelta(days=1), _clock(9)) if checked else None,
        )
        self._save_shift(store_nbr)

    def _save_shift(self, store_nbr: int) -> None:
        shift = self.shifts.pop(store_nbr)
        self.rows[CashSession.__tablename__].append(
            {key: value for key, value in shift.items() if key not in ("cash_in", "cash_out", "refunds")}
        )

    def _restock(self, second: int, day: date, store_nbr: int) -> None:
        rush = (self.today - day).days <= RUSH_DAYS
        skipped = (SOLD_OUT[store_nbr], *RUNNING_LOW[store_nbr]) if rush else ()
        for item in GOODS:
            left = self.stock[store_nbr, item.sku]
            if left < item.target * 0.45 and item.sku not in skipped:
                self.restocked[store_nbr, item.sku] = day
                self._move(
                    store_nbr, item.sku, item.target - left, self._at(day, second), movement_type="IN",
                    reason="Kiriman dari supplier", performed_by=self._manager(store_nbr),
                )

    def _count_stock(self, second: int, day: date, store_nbr: int) -> None:
        for item in self.random.sample(GOODS, 3):
            change = self.random.choice((-2, -1, 1))
            if self.stock[store_nbr, item.sku] + change > 0:
                self._move(
                    store_nbr, item.sku, change, self._at(day, second), movement_type="ADJUSTMENT",
                    reason="Hitung stok", performed_by=self._manager(store_nbr),
                )

    def _waste(self, second: int, day: date, store_nbr: int, sku: str) -> None:
        if self.stock[store_nbr, sku] >= 2:
            self._move(
                store_nbr, sku, -2, self._at(day, second), movement_type="WASTE", reason="Rusak kena air",
                performed_by=self._manager(store_nbr),
            )

    def _transfer(self, second: int, day: date, sender: int, receiver: int, sku: str, wanted: int) -> None:
        quantity, transfer_id = min(wanted, self.stock[sender, sku]), uuid.uuid4()
        for store_nbr, change, kind in ((sender, -quantity, "OUT"), (receiver, quantity, "IN")):
            if quantity:
                self._move(
                    store_nbr, sku, change, self._at(day, second), movement_type=kind, reason="Kirim ke cabang lain",
                    source="transfer", reference_id=transfer_id, performed_by=self._manager(sender),
                )

    def _pick_items(self, day: date, store_nbr: int) -> list[tuple[Goods | Service, int]]:
        rush = (self.today - day).days <= RUSH_DAYS
        weights = [
            item.weight * (8 if rush and item.sku == SOLD_OUT[store_nbr] else 1)
            * (3 if rush and item.sku in RUNNING_LOW[store_nbr] else 1)
            for item in self.catalog.values()
        ]
        wanted = self.random.choices((1, 2, 3, 4), (50, 30, 14, 6))[0]
        picked = dict.fromkeys(self.random.choices(list(self.catalog), weights, k=wanted))
        items = []
        for sku in picked:
            item = self.catalog[sku]
            if isinstance(item, Service):
                items.append((item, self.random.choice(item.quantities)))
                continue
            many = (1, 1, 1, 2, 2, 3, 5) if item.price < 10_000 else (1, 1, 1, 2)
            kept = KEPT_LOW if sku in RUNNING_LOW[store_nbr] else 0
            quantity = min(self.random.choice(many), self.stock[store_nbr, sku] - kept)
            if quantity > 0:
                items.append((item, quantity))
        return items or [(self.catalog["FTK-HP"], self.random.choice((2, 5, 10)))]

    def _sell(self, second: int, day: date, store_nbr: int, wanted=None, step: str = TAKEN, due: int = 0) -> None:
        """`wanted`, `step`, dan `due` hanya untuk pesanan hari ini yang masih di papan antrian."""
        at, shift = self._at(day, second), self.shifts[store_nbr]
        items = wanted or self._pick_items(day, store_nbr)
        rules = [
            rule for rule, starts, ends, stores in self.rules
            if starts <= at < ends and (not stores or store_nbr in stores)
        ]
        priced = []
        for item, quantity in items:
            product_id = stable_id(item.sku)
            tiers = item.tiers if isinstance(item, Service) else ()
            unit_price = float(tier_price(item.price, tiers, quantity))
            promo_id, promo_unit = best_promo(rules, product_id, item.category, unit_price)
            priced.append(PricedItem(
                product_id, quantity, unit_price, unit_cost=float(item.cost), promo_id=promo_id, promo_unit=promo_unit,
            ))
        big = sum(row.unit_price * row.quantity for row in priced) > 30_000
        discounted = wanted is None and big and self.random.random() < 0.08
        sale = price_sale(priced, self.random.choice((5.0, 10.0)) if discounted else 0.0)

        cash = self.random.random() < 0.62
        sale_id = self._add(
            Transaction, store_nbr=store_nbr, date=day, time=at.astimezone(WIB).time().replace(microsecond=0),
            promo_amount=float(sale.promo_amount), discount_pct=sale.discount_pct,
            discount_amount=float(sale.discount_amount), total_amount=float(sale.total_amount),
            discount_approved_by=self._manager(store_nbr) if sale.discount_amount else None,
            payment_method="CASH" if cash else "QRIS",
            cash_received=float(self._cash_given(sale.total_amount)) if cash else None,
            cashier_id=shift["cashier_id"], cash_session_id=shift["id"], receipt_code=secrets.token_urlsafe(16),
            created_at=at,
        )
        if cash:
            shift["cash_in"] += sale.total_amount
        lines = []
        for (item, quantity), line in zip(items, sale.lines):
            line_id = self._add(
                TransactionItem, transaction_id=sale_id, product_id=line.product_id, quantity=quantity,
                unit_price_at_time=line.unit_price_at_time, promo_id=line.promo_id,
                promo_amount=float(line.promo_amount), discount_pct=line.discount_pct,
                discount_amount=float(line.discount_amount),
                transaction_discount_amount=float(line.transaction_discount_amount), subtotal=float(line.subtotal),
                unit_cost_at_time=line.unit_cost, created_at=at,
            )
            lines.append((item, line, line_id))
            if isinstance(item, Goods):
                self._move(
                    store_nbr, item.sku, -quantity, at, movement_type="OUT", reason="Penjualan kasir",
                    source="cashier", reference_id=sale_id, performed_by=shift["cashier_id"],
                )
        self._queue(second, day, store_nbr, sale_id, lines, step, due)

        goods = [row for row in lines if isinstance(row[0], Goods)]
        if goods and day < self.today and second < _clock(18) and self.random.random() < 0.02:
            later = second + self.random.randint(1_200, 5_400)
            self._plan(later, self._refund, day, store_nbr, sale_id, self.random.choice(goods), cash)

    def _cash_given(self, total: int) -> int:
        note = self.random.choice((1, 1, 5_000, 10_000, 50_000, 100_000))
        return -(-total // note) * note

    def _refund(self, second: int, day: date, store_nbr: int, sale_id, sold, cash: bool) -> None:
        item, line, line_id = sold
        at, shift = self._at(day, second), self.shifts[store_nbr]
        amount = float(refund_amount(line.subtotal, line.quantity, 0, 1))
        damaged = self.random.random() < 0.4
        refund_id = self._add(
            Refund, transaction_id=sale_id, store_nbr=store_nbr, date=day,
            time=at.astimezone(WIB).time().replace(microsecond=0), total_amount=amount,
            payment_method="CASH" if cash else "QRIS",
            reason="damaged" if damaged else self.random.choice(("wrong_item", "changed_mind")),
            processed_by=shift["cashier_id"], approved_by=self._manager(store_nbr),
            cash_session_id=shift["id"] if cash else None, created_at=at,
        )
        self._add(
            RefundItem, refund_id=refund_id, transaction_item_id=line_id, quantity=1, amount=amount, damaged=damaged,
        )
        if cash:
            shift["refunds"] += amount
        if not damaged:
            self._move(
                store_nbr, item.sku, 1, at, movement_type="IN", reason="Refund", source="cashier",
                reference_id=sale_id, performed_by=shift["cashier_id"],
            )

    def _queue(self, second: int, day: date, store_nbr: int, sale_id, lines, step: str, due: int) -> None:
        """Satu nomor antrian kalau ada layanan yang ditunggu."""
        waiting = [(item, line_id) for item, _line, line_id in lines if isinstance(item, Service) and item.work_minutes]
        if not waiting:
            return
        self.queue_numbers[store_nbr, day] += 1
        minutes = max(item.work_minutes for item, _line_id in waiting)
        order_id = self._add(
            QueueOrder, transaction_id=sale_id, store_nbr=store_nbr, day=day,
            number=self.queue_numbers[store_nbr, day], status=step, customer_name=self.random.choice(CUSTOMERS),
            customer_phone=None, due_at=self._at(day, due or second + minutes * 60), created_at=self._at(day, second),
        )
        for _item, line_id in waiting:
            self._add(QueueJob, order_id=order_id, transaction_item_id=line_id)
        moment = second
        for status in (WAITING, WORKING, READY, TAKEN):
            self._add(
                QueueEvent, order_id=order_id, status=status, at=self._at(day, min(moment, _clock(20, 25))),
                user_id=self.shifts[store_nbr]["cashier_id"],
            )
            if status == step:
                break
            moment += self.random.randint(3, max(6, minutes // 2)) * 60

    # --- Menyusun ---

    def _plan_day(self, day: date) -> None:
        age = (self.today - day).days
        for store_nbr, *_ in BRANCHES:
            cashiers = self._staff(ROLE_CASHIER, store_nbr)
            # Hari ini kasir demo belum membuka shift, jadi pengunjung bisa mencobanya.
            cashier = cashiers[-1] if age == 0 else cashiers[age % len(cashiers)]
            self._plan(_clock(7, 30) + self.random.randint(0, 600), self._open_shift, day, store_nbr, cashier)
            if age == 0:
                self._plan_today(day, store_nbr)
                continue
            sales = SALES_PER_DAY[store_nbr] * WEEKDAY_FACTOR[day.weekday()] * self.random.uniform(0.85, 1.2)
            for _ in range(round(sales)):
                self._plan(self.random.randint(_clock(8), _clock(20)), self._sell, day, store_nbr)
            if day.weekday() in RESTOCK_WEEKDAYS:
                self._plan(_clock(7, 45), self._restock, day, store_nbr)
            if age == 6 + store_nbr:
                self._plan(_clock(7, 50), self._count_stock, day, store_nbr)
            if self.random.random() < 0.3:
                self._plan(self.random.randint(_clock(9), _clock(17)), self._petty, day, store_nbr)
            self._plan(_clock(20, 30) + self.random.randint(0, 900), self._close_shift, day, store_nbr)
        if age == 20:
            self._plan(_clock(9), self._waste, day, 2, "KRT-WARNA")
        for before, sender, receiver, sku, quantity in TRANSFERS:
            if age == before:
                self._plan(_clock(10), self._transfer, day, sender, receiver, sku, quantity)

    def _plan_today(self, day: date, store_nbr: int) -> None:
        for _ in range(5):
            self._plan(self.random.randint(_clock(8), _clock(9, 30)), self._sell, day, store_nbr)
        # Pesanan yang masih di papan antrian. Jam janji lewat 24 berarti besok.
        for index, (sku, quantity, step, due) in enumerate((
            ("FOTO-4R", 12, READY, _clock(10)),
            ("JLD-HC", 2, WORKING, _clock(24 + 10)),
            ("JLD-SPR", 3, WAITING, _clock(16 + store_nbr)),
        )):
            self._plan(
                _clock(8, 10 + 15 * index), self._sell, day, store_nbr, [(self.catalog[sku], quantity)], step, due
            )

    def _add_inventory(self) -> None:
        opened = self._at(self.today - timedelta(days=DAYS), _clock(6))
        for (store_nbr, sku), left in self.stock.items():
            target = self.catalog[sku].target
            minimum, reorder = max(2, target // 7), max(4, target * 3 // 10)
            if sku in RUNNING_LOW[store_nbr] and left > minimum:
                minimum, reorder = left + 2, left + 10
            self.rows[Inventory.__tablename__].append({
                "id": stable_id(f"{sku}:{store_nbr}"), "product_id": stable_id(sku), "store_nbr": store_nbr,
                "current_stock": left, "min_stock": minimum, "reorder_point": reorder, "max_stock": target * 2,
                "last_restock_date": self.restocked.get((store_nbr, sku), self.today - timedelta(days=DAYS)),
                "version": self.moves[store_nbr, sku], "created_at": opened,
            })

    def build(self) -> dict[str, list[dict]]:
        """Baris per nama tabel."""
        self._add_people_and_places()
        self._add_catalog()
        self._add_promos()
        for age in range(DAYS, -1, -1):
            day = self.today - timedelta(days=age)
            self._plan_day(day)
            while self.events:
                second, _order, action, args = heapq.heappop(self.events)
                action(second, *args)
        for store_nbr, *_ in BRANCHES:
            self._save_shift(store_nbr)
        self._add_inventory()
        return dict(self.rows)


def _barcode(index: int) -> str:
    """EAN-13 dengan awalan 20, yang memang untuk pemakaian di dalam toko, jadi tidak menabrak barang sungguhan."""
    digits = f"20{index:010d}"
    total = sum(int(digit) * (3 if place % 2 else 1) for place, digit in enumerate(digits))
    return f"{digits}{-total % 10}"

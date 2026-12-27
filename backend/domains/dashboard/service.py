from collections import defaultdict
from datetime import date, datetime, time, timedelta
from statistics import median

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from core import clock
from domains.dashboard import repository as dashboard_repo
from domains.dashboard.schemas import (
    BerandaBranchDay,
    BerandaBranchRow,
    BerandaBranches7d,
    BerandaHourBucket,
    BerandaHourly,
    BerandaTopProduct,
    DashboardBerandaResponse,
    DashboardBranchComparisonItem,
    DashboardInventory,
    DashboardModel,
    DashboardOverviewResponse,
    DashboardPeriodKpi,
    DashboardToday,
)
from domains.branches.models import Branch
from domains.inventory.service import get_stock_summary
from domains.sales.ledger import item_revenue, revenue
from domains.sales.service import get_today_summary


def _get_today_items_sold(db: Session, store_nbr: int | None = None) -> int:
    query = db.query(func.sum(item_revenue.c.quantity)).filter(item_revenue.c.date == clock.today_wib())
    if store_nbr is not None:
        query = query.filter(item_revenue.c.store_nbr == store_nbr)
    return int(query.scalar() or 0)


def _stock_health_percent(safe_count: int, total_products: int) -> int:
    if total_products <= 0:
        return 0
    return round((safe_count / total_products) * 100)


def _get_branch_comparison(db: Session, stock_health: int, store_nbr: int | None = None):
    today_date = clock.today_wib()
    query = (
        db.query(
            Branch.store_nbr.label("store_nbr"),
            Branch.name.label("name"),
            func.coalesce(func.sum(revenue.c.sales), 0).label("transactions"),
            func.coalesce(func.sum(revenue.c.amount), 0).label("revenue"),
        )
        .outerjoin(
            revenue,
            and_(
                revenue.c.store_nbr == Branch.store_nbr,
                revenue.c.date == today_date,
            ),
        )
        .filter(Branch.is_active.is_(True))
        .group_by(Branch.id, Branch.store_nbr, Branch.name)
        .order_by(Branch.store_nbr.asc())
    )
    if store_nbr is not None:
        query = query.filter(Branch.store_nbr == store_nbr)

    return [
        DashboardBranchComparisonItem(
            store_nbr=row.store_nbr,
            name=row.name,
            revenue=float(row.revenue or 0),
            transactions=int(row.transactions or 0),
            stock_health=stock_health,
        )
        for row in query.limit(12).all()
    ]


def get_dashboard_overview(db: Session, store_nbr: int | None = None) -> DashboardOverviewResponse:
    today_raw = get_today_summary(db, store_nbr=store_nbr)
    stock_raw = get_stock_summary(db, store_nbr=store_nbr)

    today_revenue = float(today_raw.get("total_revenue", 0) or 0)
    today_transactions = int(today_raw.get("total_transactions", 0) or 0)
    stock_health = _stock_health_percent(stock_raw.safe, stock_raw.total_products)

    return DashboardOverviewResponse(
        today=DashboardToday(
            revenue=today_revenue,
            transactions=today_transactions,
            items_sold=_get_today_items_sold(db, store_nbr=store_nbr),
        ),
        inventory=DashboardInventory(
            total_products=stock_raw.total_products,
            safe=stock_raw.safe,
            low=stock_raw.low,
            critical=stock_raw.critical,
            overstock=stock_raw.overstock,
            out_of_stock=stock_raw.out_of_stock,
            total_inventory_value=stock_raw.total_inventory_value,
        ),
        model=DashboardModel(accuracy=None, metric_source=None),
        branch_comparison=_get_branch_comparison(db, stock_health=stock_health, store_nbr=store_nbr),
        period_kpis=[
            DashboardPeriodKpi(period="today", revenue=today_revenue, transactions=today_transactions),
            DashboardPeriodKpi(period="week", revenue=0, transactions=0),
            DashboardPeriodKpi(period="month", revenue=0, transactions=0),
        ],
    )


# ---------------------------------------------------------------------------
# Beranda (R5)
# ---------------------------------------------------------------------------

DAYS_SHOWN = 7
REFERENCE_WEEKS = 4
TOP_PRODUCTS_LIMIT = 5


def _as_wib(moment: datetime) -> datetime:
    """Waktu tanpa zona dianggap WIB; waktu berzona diubah ke WIB."""
    if moment.tzinfo is None:
        return moment.replace(tzinfo=clock.WIB)
    return moment.astimezone(clock.WIB)


def _usual_and_ratio(revenue: float, references: list[float | None]) -> tuple[float | None, float | None, int]:
    """Nilai biasa = median 4 hari pembanding. `None` = hari pembanding tanpa transaksi sama sekali.

    Kurang dari 4 hari berdata: biasa dan rasio null. Biasa 0: rasio null (UI menampilkan "—").
    """
    reference_days = sum(1 for value in references if value is not None)
    if reference_days < REFERENCE_WEEKS:
        return None, None, reference_days
    usual = float(median(references))
    ratio = revenue / usual if usual > 0 else None
    return usual, ratio, reference_days


def _today_by_branch(today: date, hourly_rows) -> dict[int, tuple[float, time | None]]:
    """Omzet hari ini dan jam penjualan terakhir per cabang, dari baris per jam yang sama."""
    totals: dict[int, tuple[float, time | None]] = {}
    for row in hourly_rows:
        if row.date != today:
            continue
        amount, last_time = totals.get(row.store_nbr, (0.0, None))
        times = [moment for moment in (last_time, row.last_time) if moment is not None]
        totals[row.store_nbr] = (amount + float(row.revenue or 0), max(times, default=None))
    return totals


def _hourly(today: date, current_hour: int, hourly_rows, opening_hours: list[int]) -> BerandaHourly:
    yesterday = today - timedelta(days=1)
    revenue: dict[tuple[date, int], float] = defaultdict(float)
    transactions: dict[tuple[date, int], int] = defaultdict(int)
    for row in hourly_rows:
        key = (row.date, int(row.hour))
        revenue[key] += float(row.revenue or 0)
        transactions[key] += int(row.transactions or 0)

    # Mulai dari jam buka paling awal, atau lebih pagi kalau sudah ada transaksi sebelumnya,
    # supaya jumlah semua jam sama dengan total. Jam berjalan selalu ada, walau belum buka.
    start_hour = min([current_hour, *opening_hours, *(hour for _, hour in revenue)])
    buckets = [
        BerandaHourBucket(
            hour=hour,
            revenue=revenue.get((today, hour), 0.0),
            transactions=transactions.get((today, hour), 0),
            yesterday_revenue=revenue.get((yesterday, hour), 0.0),
            is_partial=hour == current_hour,
        )
        for hour in range(start_hour, current_hour + 1)
    ]

    today_total = sum(bucket.revenue for bucket in buckets)
    yesterday_total = sum(bucket.yesterday_revenue for bucket in buckets)
    return BerandaHourly(
        current_hour=current_hour,
        buckets=buckets,
        today_total=today_total,
        today_transactions=sum(bucket.transactions for bucket in buckets),
        yesterday_same_time_total=yesterday_total,
        yesterday_same_time_transactions=sum(transactions.get((yesterday, bucket.hour), 0) for bucket in buckets),
        change_vs_yesterday=today_total / yesterday_total - 1 if yesterday_total > 0 else None,
    )


def _branches_7d(today: date, branches, closed_rows, today_by_branch) -> BerandaBranches7d:
    closed = {(row.store_nbr, row.date): row for row in closed_rows}
    dates = [today - timedelta(days=offset) for offset in range(DAYS_SHOWN - 1, -1, -1)]

    def revenue_on(store_nbr: int, day: date) -> float:
        if day == today:
            return today_by_branch.get(store_nbr, (0.0, None))[0]
        row = closed.get((store_nbr, day))
        return float(row.revenue or 0) if row else 0.0

    def reference_value(store_nbr: int, reference_day: date, cutoff_today: bool) -> float | None:
        row = closed.get((store_nbr, reference_day))
        # Hari yang hanya berisi refund bukan hari yang punya transaksi (SPEC 4.13).
        if row is None or not row.transactions:
            return None
        # Hari tertutup dibandingkan sehari penuh; hari ini sampai jam yang sama.
        return float((row.revenue_until_cutoff if cutoff_today else row.revenue) or 0)

    rows = []
    for branch in branches:
        days = []
        for day in dates:
            revenue = revenue_on(branch.store_nbr, day)
            references = [
                reference_value(branch.store_nbr, day - timedelta(weeks=week), cutoff_today=day == today)
                for week in range(1, REFERENCE_WEEKS + 1)
            ]
            usual, ratio, reference_days = _usual_and_ratio(revenue, references)
            days.append(
                BerandaBranchDay(
                    date=day,
                    revenue=revenue,
                    usual=usual,
                    ratio=ratio,
                    reference_days=reference_days,
                    is_today=day == today,
                )
            )
        last_time = today_by_branch.get(branch.store_nbr, (0.0, None))[1]
        rows.append(
            BerandaBranchRow(
                store_nbr=branch.store_nbr,
                name=branch.name,
                today_revenue=days[-1].revenue,
                last_sale_at=datetime.combine(today, last_time, tzinfo=clock.WIB) if last_time else None,
                days=days,
            )
        )
    return BerandaBranches7d(dates=dates, branches=rows, today_total=sum(row.today_revenue for row in rows))


def _top_products(product_rows) -> list[BerandaTopProduct]:
    top_revenue = float(product_rows[0].revenue or 0) if product_rows else 0.0
    return [
        BerandaTopProduct(
            product_id=str(row.product_id),
            name=row.name,
            revenue=float(row.revenue or 0),
            quantity=int(row.quantity or 0),
            share_of_top=float(row.revenue or 0) / top_revenue if top_revenue > 0 else 0.0,
        )
        for row in product_rows
    ]


def get_dashboard_beranda(
    db: Session,
    store_nbr: int | None = None,
    as_of: datetime | None = None,
    revenue_hidden: bool = False,
) -> DashboardBerandaResponse:
    """Ringkasan Beranda per `as_of` (default sekarang, WIB) untuk cabang aktif dalam cakupan.

    Empat query, apa pun jumlah cabangnya: cabang, omzet hari tertutup per cabang per tanggal
    (34 hari, untuk 6 hari terakhir dan pembanding), omzet per cabang per jam untuk kemarin
    dan hari ini (satu-satunya sumber angka hari ini), dan barang terlaris. Transaksi hari ini
    sesudah jam `as_of` tidak dihitung. `revenue_hidden`: tanpa angka penjualan sama sekali.
    """
    as_of = _as_wib(as_of or clock.now_wib())
    today = as_of.date()
    yesterday = today - timedelta(days=1)
    cutoff = as_of.time()

    branches = [] if revenue_hidden else dashboard_repo.list_active_branches(db, store_nbr=store_nbr)
    store_nbrs = [branch.store_nbr for branch in branches]
    if store_nbrs:
        first_day = today - timedelta(days=DAYS_SHOWN - 1, weeks=REFERENCE_WEEKS)
        closed_rows = dashboard_repo.closed_day_revenue_by_branch(db, store_nbrs, first_day, yesterday, cutoff)
        hourly_rows = dashboard_repo.hourly_revenue_by_branch(db, store_nbrs, [yesterday, today], cutoff)
        product_rows = dashboard_repo.top_products(db, store_nbrs, today, cutoff, TOP_PRODUCTS_LIMIT)
    else:
        closed_rows, hourly_rows, product_rows = [], [], []

    opening_hours = [branch.opening_time.hour for branch in branches if branch.opening_time is not None]
    return DashboardBerandaResponse(
        as_of=as_of,
        date=today,
        hourly=_hourly(today, as_of.hour, hourly_rows, opening_hours),
        branches_7d=_branches_7d(today, branches, closed_rows, _today_by_branch(today, hourly_rows)),
        top_products_today=_top_products(product_rows),
        revenue_hidden=revenue_hidden,
    )

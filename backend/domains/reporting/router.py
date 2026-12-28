"""
Domain Reporting — HTTP Router.

Endpoint:
    GET    /reporting/templates        Metadata 4 export type (untuk dropdown UI)
    GET    /reporting/dashboard-stats  Ringkasan KPI lama (tidak dipakai halaman Laporan R7)
    GET    /reporting/sales-overview   Halaman Laporan (R7): satu potret periode berjalan sampai
                                       `as_of` server (total, cabang, seri, metode bayar, terlaris)
                                       dengan pembanding di posisi kalender yang sama
    POST   /reporting/export           Generate & stream file (CSV/XLSX), N hari termasuk hari ini
    GET    /reporting/history          Audit log export sebelumnya
"""
from __future__ import annotations

from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from core.database import DB_SESSION
from core.rate_limit import account_rate_limit_key, limiter
from core.spreadsheet import CSV_MEDIA_TYPE, DOWNLOAD, XLSX_MEDIA_TYPE, send
from core.security import get_current_user, get_current_user_payload, require_roles, resolve_store_scope
from domains.branches import repository as branch_repo
from domains.finance.service import split_is_hidden
from domains.identity.constants import ADMIN_OWNER_ROLES, STOCK_ROLES
from domains.identity.models import User
from domains.reporting.models import ExportFormat, ExportPeriod
from domains.reporting.schemas import (
    ExportHistoryItem, ExportRequest, ReportAsOf, ReportingDashboardStatsResponse,
    SalesOverviewResponse, TemplateInfo,
)
from domains.reporting.service import ReportingService, get_sales_overview

router = APIRouter(prefix="/reporting", tags=["Reporting"])

# Laporan bukan untuk kasir, yang hanya melihat transaksinya sendiri (SPEC 2). Dipasang di setiap endpoint, bukan
# di router: unduhan harus mendapat giliran `HEAVY_WORK` sebelum pemeriksaan peran memakai koneksi database.
NOT_FOR_CASHIERS = Depends(require_roles(STOCK_ROLES))


# DI factory — kelola Session per-request, hindari circular import.
def get_reporting_service(db: Session = DB_SESSION) -> ReportingService:
    return ReportingService(db)


@router.get(
    "/templates",
    response_model=List[TemplateInfo],
    summary="List metadata export template (untuk dropdown UI)",
    dependencies=[NOT_FOR_CASHIERS],
)
def list_templates(
    _: User = Depends(get_current_user),
    service: ReportingService = Depends(get_reporting_service),
):
    return service.list_templates()


@router.get(
    "/dashboard-stats",
    response_model=ReportingDashboardStatsResponse,
    summary="Ringkasan KPI dashboard reporting",
    dependencies=[NOT_FOR_CASHIERS],
)
def dashboard_stats(
    period: str = Query("month", pattern="^(week|month|quarter|year)$"),
    store_nbr: Optional[int] = Query(None),
    service: ReportingService = Depends(get_reporting_service),
    user_payload: dict = Depends(get_current_user_payload),
):
    """Role cabang hanya melihat tokonya sendiri (lihat `resolve_store_scope`)."""
    store_nbr = resolve_store_scope(store_nbr, user_payload)
    return service.get_dashboard_stats(period=period, store_nbr=store_nbr)


@router.get(
    "/sales-overview",
    response_model=SalesOverviewResponse,
    summary="Omzet per cabang dan terlaris per periode, dengan pembanding",
    dependencies=[NOT_FOR_CASHIERS],
)
def sales_overview(
    period: ExportPeriod = Query(
        ExportPeriod.MONTH,
        description="Periode kalender WIB: week (mulai Senin), month, quarter, year.",
    ),
    store_nbr: Optional[int] = Query(None),
    as_of: Annotated[
        ReportAsOf,
        Query(
            description=(
                "Waktu acuan (ISO 8601). Kosong = sekarang. Tanpa zona waktu dianggap WIB. "
                "Tahun 2000-2100, paling lambat sekarang + 1 hari; di luar itu 422."
            ),
        ),
    ] = None,
    db: Session = DB_SESSION,
    user_payload: dict = Depends(get_current_user_payload),
):
    """
    Halaman Laporan, satu potret sampai `as_of` (kosong = sekarang di server):
    omzet, transaksi, dan rata-rata per transaksi per cabang; seri per hari (per bulan untuk
    year) dengan hari ini atau bulan ini `is_partial`; omzet per metode bayar; dan 5 barang
    terlaris. Semua angka periode berjalan berasal dari satu query, jadi selalu cocok.
    Pembanding: periode sebelumnya di posisi kalender yang sama (lihat `sales_windows`), plus
    total seluruh periode sebelumnya. Role cabang hanya tokonya sendiri.
    """
    store_nbr = resolve_store_scope(store_nbr, user_payload)
    return get_sales_overview(
        db, period=period, store_nbr=store_nbr, as_of=as_of, hide_split=split_is_hidden(db, user_payload, store_nbr)
    )


@router.post(
    "/export",
    summary="Generate dan download report (CSV/XLSX)",
    response_class=Response,
    dependencies=[*DOWNLOAD, NOT_FOR_CASHIERS],
)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def generate_export(
    request: Request,
    payload: ExportRequest,
    current_user: User = Depends(get_current_user),
    user_payload: dict = Depends(get_current_user_payload),
    service: ReportingService = Depends(get_reporting_service),
):
    """
    Generate report on-demand dan stream file ke client.

    **Aturan akses store_nbr** (lihat `resolve_store_scope`, dari JWT):
    - admin / owner: boleh kosongkan (semua cabang) atau pilih spesifik.
    - inventory_manager: kosong = tokonya sendiri; toko lain atau
      tanpa toko di token ditolak 403.
    """
    effective_store_nbr: Optional[int] = resolve_store_scope(payload.store_nbr, user_payload)
    if effective_store_nbr is not None and branch_repo.get_branch_by_store_nbr(service.db, effective_store_nbr) is None:
        raise HTTPException(
            status_code=400,
            detail={"code": "CABANG_TIDAK_DIKENAL", "message": f"Branch {effective_store_nbr} not found."},
        )

    file, filename, row_count = service.generate_export(
        export_type=payload.export_type,
        period=payload.period,
        export_format=payload.export_format,
        requested_by=current_user.id,
        store_nbr=effective_store_nbr,
        hide_split=split_is_hidden(service.db, user_payload, effective_store_nbr),
    )

    media_type = CSV_MEDIA_TYPE if payload.export_format == ExportFormat.CSV else XLSX_MEDIA_TYPE
    return send(file, filename, media_type, **{"X-Row-Count": str(row_count)})


@router.get(
    "/history",
    response_model=List[ExportHistoryItem],
    summary="Riwayat export — admin/owner lihat semua, user lain lihat miliknya",
    dependencies=[NOT_FOR_CASHIERS],
)
def list_history(
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    service: ReportingService = Depends(get_reporting_service),
):
    # admin & owner lihat semua history; role lain hanya miliknya sendiri
    requested_by = None if current_user.role in ADMIN_OWNER_ROLES else current_user.id
    return service.list_export_history(requested_by=requested_by, limit=limit)

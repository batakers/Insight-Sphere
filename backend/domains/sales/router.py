"""
Sales Router — HTTP Endpoint Layer.
Kurus dan bersih: hanya menerima request, delegasi ke service, kembalikan response.
"""
from datetime import date
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from sqlalchemy.orm import Session
from typing import List, Optional

from core.client_ip import client_ip, client_user_agent
from core.database import get_db
from core.rate_limit import account_rate_limit_key, limiter
from core.security import (
    get_current_user,
    get_current_user_payload,
    require_owner_or_admin,
    require_roles,
    require_store_access,
    resolve_store_scope,
)
from domains.identity.constants import STOCK_ROLES
from domains.identity.models import User
from domains.sales.schemas import (
    CheckoutResponse,
    DiscountApprovalRequest,
    DiscountApprovalResponse,
    HistoryTab,
    RefundCreate,
    PublicReceipt,
    RefundResponse,
    TransactionCreate,
    TransactionDetailResponse,
    TransactionHistoryResponse,
    TransactionResponse,
    TransactionBatchCreate,
    TransactionSummaryResponse,
)
from domains.sales import history as sales_history
from domains.sales import receipts
from domains.sales import refunds as sales_refunds
from domains.sales import service as sales_service
from domains.sales import repository as sales_repo
from domains.sales.exceptions import CheckoutError

router = APIRouter(
    prefix="/transactions",
    tags=["Transactions"]
)


def get_checkout_actor(
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
) -> sales_service.CheckoutActor:
    """
    Pencatat transaksi checkout. Wajib login (401 tanpa token valid).
    `user_id` dari tabel users; `role` dan `store_nbr` dari JWT, sama seperti `require_store_access`.
    """
    store_nbr = payload.get("store_nbr")
    return sales_service.CheckoutActor(
        user_id=current_user.id,
        role=payload.get("role"),
        store_nbr=int(store_nbr) if store_nbr is not None else None,
        user=current_user,
    )


def _checkout_http_error(error: CheckoutError) -> HTTPException:
    return HTTPException(status_code=error.status_code, detail=error.to_detail(), headers=error.headers)


@router.post("/", response_model=CheckoutResponse, status_code=201)
def create_transaction(
    transaction: TransactionCreate,
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """
    Endpoint Kasir:
    Mencatat totalan keranjang transaksi baru. Memfilter input kotor via Pydantic Data Contracts.
    `cashier_id` dan shift diambil dari user yang login (409 `SHIFT_BELUM_DIBUKA` tanpa shift);
    kasir hanya boleh mencatat untuk tokonya sendiri (403).
    Diskon dikirim sebagai persen (`discount_pct` per barang dan per transaksi) dan nilainya dihitung
    server. Diskon dari kasir wajib membawa `discount_approval_code` (lihat `/discount-approvals`).
    """
    try:
        return sales_service.create_single_transaction(db, transaction, actor)
    except CheckoutError as e:
        # 409 STOK_TIDAK_CUKUP / STOK_CONFLICT, 403 AKSES_TOKO_DITOLAK, 400 lainnya; lihat `detail.code`.
        raise _checkout_http_error(e)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        raise HTTPException(status_code=500, detail="Internal Server Error during checkout.")


@router.post("/discount-approvals", response_model=DiscountApprovalResponse, status_code=201)
@limiter.limit("5/minute", key_func=account_rate_limit_key)
def approve_discount(
    request: Request,
    approval: DiscountApprovalRequest,
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """
    Persetujuan diskon di layar kasir (SPEC 4.1): atasan memasukkan username dan PIN-nya,
    kasir tetap yang login. Kodenya berlaku 5 menit, sekali pakai, dan hanya untuk kasir,
    cabang, dan isi keranjang ini. Angka di jawaban sama dengan yang akan dicatat.

    PIN salah dijawab 403 (`PENYETUJU_DITOLAK`), bukan 401, supaya kasir tidak ikut keluar.
    Dibatasi 5 kali per menit per akun kasir, dan PIN salah per username atasan
    (`PENYETUJU_TERKUNCI`, `LOGIN_LOCK_TIERS`, dihitung terpisah dari halaman Masuk).
    """
    try:
        return sales_service.request_discount_approval(
            db, approval, actor, ip_address=client_ip(request), user_agent=client_user_agent(request)
        )
    except CheckoutError as e:
        raise _checkout_http_error(e)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/batch", status_code=207)
def sync_offline_transactions(
    batch: TransactionBatchCreate,
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """
    Offline Sync Endpoint:
    Menerima tumpukan keranjang transaksi dari browser kasir yang sempat mati internet.
    Aturan login dan toko sama dengan `POST /transactions/`; transaksi untuk toko lain
    gagal sendiri (`error_code` AKSES_TOKO_DITOLAK) tanpa menghentikan batch. Transaksi
    berdiskon ditolak (`DISKON_BUTUH_KONEKSI`).
    """
    return sales_service.sync_offline_transactions(db, batch, actor)


@router.get("/mine", response_model=List[TransactionResponse])
def read_my_transactions(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    date_from: Optional[date] = Query(None, description="Filter tanggal awal (inklusif)"),
    date_to: Optional[date] = Query(None, description="Filter tanggal akhir (inklusif)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Transaksi milik kasir yang sedang login (Transaksi Saya).
    cashier_id diambil dari JWT — tidak bisa di-spoof oleh client.
    """
    return sales_repo.get_transactions_with_items(
        db,
        skip=skip,
        limit=limit,
        cashier_id=current_user.id,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/", response_model=List[TransactionResponse])
def read_transactions(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    cashier_id: Optional[UUID] = Query(None, description="Filter by kasir (UUID)"),
    date_from: Optional[date] = Query(None, description="Filter tanggal awal (inklusif)"),
    date_to: Optional[date] = Query(None, description="Filter tanggal akhir (inklusif)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _payload: dict = Depends(require_owner_or_admin),
):
    """
    Endpoint Dashboard Admin/Owner:
    Mengambil list transaksi semua toko dengan filter opsional (cashier, tanggal) dan Eager Loading.
    Role lain mendapat 403; kasir memakai `GET /transactions/mine`.
    """
    return sales_repo.get_transactions_with_items(
        db,
        skip=skip,
        limit=limit,
        cashier_id=cashier_id,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/summary", response_model=TransactionSummaryResponse)
def transaction_summary(
    date_from: date = Query(...),
    date_to: date = Query(...),
    store_nbr: Optional[int] = Query(None, description="Filter by store number"),
    group_by: str = Query("day", pattern="^(day|week|month)$"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """
    Ringkasan transaksi untuk halaman laporan: total, payment mix, dan time series.
    Bukan untuk kasir (SPEC 2). Manajer stok hanya melihat tokonya sendiri (lihat `resolve_store_scope`).
    """
    store_nbr = resolve_store_scope(store_nbr, payload)
    try:
        return sales_service.get_transaction_summary(
            db,
            date_from=date_from,
            date_to=date_to,
            group_by=group_by,
            store_nbr=store_nbr,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/summary/today")
def get_today_summary(
    branch_id: Optional[UUID] = Query(None, description="Specific branch UUID (stores.id)"),
    store_nbr: Optional[int] = Query(None, description="Filter by store number"),
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
):
    """
    Live Summary Dashboard:
    Menghitung total omzet hari ini menggunakan agregasi langsung tingkat DB.
    Wajib login. Role cabang hanya melihat tokonya sendiri; `branch_id` milik toko lain 403.
    """
    store_nbr = resolve_store_scope(store_nbr, payload)
    if branch_id is not None:
        require_store_access(sales_repo.get_store_nbr_by_branch_id(db, branch_id), payload)
    return sales_service.get_today_summary(db, branch_id, store_nbr)


@router.get("/history", response_model=TransactionHistoryResponse)
def transaction_history(
    day: Optional[date] = Query(None, description="Hari WIB. Kosong: hari ini, atau semua hari shift itu."),
    tab: HistoryTab = Query("all"),
    query: str = Query("", max_length=64, description="Nomor transaksi, sebagian atau lengkap."),
    store_nbr: Optional[int] = Query(None),
    cashier_id: Optional[UUID] = Query(None, description="Diabaikan selain untuk admin/owner."),
    cash_session_id: Optional[UUID] = Query(None, description="Hanya penjualan di shift ini."),
    limit: int = Query(10, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """Riwayat Transaksi: filter, halaman, dan angkanya dihitung server. Selain admin/owner hanya miliknya."""
    return sales_history.list_history(
        db, actor, day=day, tab=tab, query=query, store_nbr=store_nbr, cashier_id=cashier_id,
        cash_session_id=cash_session_id, limit=limit, offset=offset,
    )


@router.get("/by-number/{number}", response_model=TransactionDetailResponse)
@limiter.limit("30/minute", key_func=account_rate_limit_key)
def transaction_by_number(
    request: Request,
    number: str = Path(..., pattern=r"^[0-9a-fA-F]{8}$", description="Nomor lengkap di struk."),
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """
    Penjualan untuk di-refund (SPEC 4.4). Kasir boleh membuka penjualan kasir lain di cabangnya,
    tetapi hanya dengan nomor lengkap; penjualan cabang lain dijawab 404.
    """
    try:
        return sales_refunds.find_by_number(db, number, actor)
    except CheckoutError as e:
        raise _checkout_http_error(e)


@router.post("/{transaction_id}/refunds", response_model=RefundResponse, status_code=201)
@limiter.limit("5/minute", key_func=account_rate_limit_key)
def create_refund(
    request: Request,
    transaction_id: UUID,
    refund: RefundCreate,
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """
    Catat refund: stok, uang laci, dan catatannya sekaligus. Refund tunai butuh shift terbuka
    milik yang login (409 `SHIFT_BELUM_DIBUKA`). PIN atasan salah dijawab 403, dengan batas
    percobaan yang sama seperti persetujuan diskon.
    """
    try:
        return sales_refunds.create_refund(
            db, transaction_id, refund, actor,
            ip_address=client_ip(request), user_agent=client_user_agent(request),
        )
    except CheckoutError as e:
        raise _checkout_http_error(e)


# Harus paling bawah, supaya kata seperti "history" dan "mine" tidak dibaca sebagai id.
@router.get("/{transaction_id}", response_model=TransactionDetailResponse)
def transaction_detail(
    transaction_id: UUID,
    db: Session = Depends(get_db),
    actor: sales_service.CheckoutActor = Depends(get_checkout_actor),
):
    """Rincian satu transaksi beserta barangnya; 404 bila tidak ada, 403 bila bukan penjualan sendiri."""
    try:
        return sales_history.get_detail(db, transaction_id, actor)
    except CheckoutError as e:
        raise _checkout_http_error(e)


receipts_router = APIRouter(prefix="/receipts", tags=["Receipts"])


@receipts_router.get("/{code}", response_model=PublicReceipt)
def get_public_receipt(code: str, response: Response, db: Session = Depends(get_db)):
    """Struk digital untuk pembeli, tanpa login. Berlaku 30 hari."""
    response.headers["Cache-Control"] = "private, no-store"
    try:
        return receipts.get_public_receipt(db, code)
    except CheckoutError as e:
        raise _checkout_http_error(e)

"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { ChevronLeft, ScanBarcode, Search, WifiOff, X } from "lucide-react";
import { Toaster } from "sonner";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { routes } from "@/app/routes";
import { useProducts } from "@/app/hooks/useProducts";
import { useServices } from "@/app/hooks/useLayanan";
import { useActivePromos } from "@/app/hooks/usePromos";
import { useCart } from "@/app/hooks/useCart";
import { useCartDiscount } from "@/app/hooks/useCartDiscount";
import { useCheckout, type CheckoutFailure } from "@/app/hooks/useCheckout";
import { useActiveBranchesQuery, useBranchName } from "@/app/hooks/useBranchName";
import { useNow } from "@/app/hooks/useNow";
import { useOnlineStatus } from "@/app/hooks/useOnlineStatus";
import { useStoreSettings } from "@/app/hooks/useStoreSettings";
import { useCurrentShift, useShiftActions } from "@/app/hooks/useShift";
import { RitmaLogo } from "@/app/components/RitmaLogo";
import { ProductCard } from "@/app/components/pos/ProductCard";
import { QueueStrip } from "@/app/components/pos/QueueStrip";
import type { PaymentDraft } from "@/app/components/pos/CartPanel";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { tillBranch } from "@/app/lib/branch-scope";
import { Z } from "@/app/lib/elevation";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import { MEDIA } from "@/app/lib/responsive";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { getMobileCartBarState } from "@/app/lib/pos-mobile-cart";
import type { ScanResult } from "@/app/lib/camera-scan";
import { findScanMatch, findScanned, productCardState, searchCatalog } from "@/app/lib/pos-catalog";
import { serviceProducts } from "@/app/lib/layanan-view";
import { bestPromo, withPromos } from "@/app/lib/promo-view";
import { EMPTY_QUEUE, queueErrors, queueRequest, workMinutes, type QueueDraft } from "@/app/lib/antrian-view";
import { receiptStore } from "@/app/lib/toko-view";
import {
  applyApproval,
  applyOwnDiscount,
  approvalRequest,
  canGiveDiscount,
  classifyApprovalError,
  draftPcts,
  EMPTY_DRAFT,
  priceDiscount,
  type ApprovalError,
  type DiscountDraft,
} from "@/app/lib/pos-discount";
import { payBlockReason } from "@/app/lib/pos-payment";
import { pendingNotice, saleFingerprint } from "@/app/lib/pos-pending-checkout";
import { buildCompletedSale, type CompletedSale } from "@/app/lib/pos-completed-sale";
import { transactionService } from "@/app/services/transactionService";

/** Kerangka abu seukuran panel pesanan, selama panelnya dimuat. */
function PosPanelSkeleton() {
  return (
    <div className={KASIR.order.skeleton} aria-hidden="true">
      <div className={cn(KASIR.card.skeletonBlock, "h-7 w-36")} />
      <div className={cn(KASIR.card.skeletonBlock, "h-12 w-full")} />
      <div className={cn(KASIR.card.skeletonBlock, "h-12 w-full")} />
      <div className="flex-1" />
      <div className={cn(KASIR.card.skeletonBlock, "h-9 w-1/2 self-end")} />
      <div className={cn(KASIR.card.skeletonBlock, "h-12 w-full")} />
      <div className={cn(KASIR.card.skeletonBlock, "h-14 w-full rounded-full")} />
    </div>
  );
}

/** Lapisan kosong selama layar sukses bayar dimuat. */
function PosModalSkeleton() {
  return <div className={cn(Z.overlay, KASIR.success.overlay)} aria-hidden="true" />;
}

/** Keadaan layar "Memuat": kartu abu seukuran kartu produk, tanpa angka nol. */
function CatalogSkeleton({ label }: { label: string }) {
  return (
    <div className={KASIR.card.grid} role="status" aria-label={label}>
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={KASIR.card.skeleton} aria-hidden="true">
          <div className={cn(KASIR.card.skeletonBlock, "aspect-[4/3] w-full rounded-xl")} />
          <div className={cn(KASIR.card.skeletonBlock, "h-4 w-4/5")} />
          <div className={cn(KASIR.card.skeletonBlock, "h-3.5 w-1/2")} />
          <div className="mt-auto flex items-center justify-between">
            <div className={cn(KASIR.card.skeletonBlock, "h-4 w-16")} />
            <div className={cn(KASIR.card.skeletonBlock, "size-11 rounded-full")} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Daftar kosong: satu kalimat pendek dan satu tombol (papan "Keadaan layar"). */
function CatalogEmpty({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <div className={KASIR.empty.box}>
      <p className={KASIR.empty.text}>{text}</p>
      {action && (
        <button type="button" onClick={onAction} className={KASIR.empty.action}>
          {action}
        </button>
      )}
    </div>
  );
}

const CartPanel = dynamic(
  () => import("@/app/components/pos/CartPanel").then((mod) => mod.CartPanel),
  { ssr: false, loading: () => <PosPanelSkeleton /> }
);
const PaymentModal = dynamic(
  () => import("@/app/components/pos/PaymentModal").then((mod) => mod.PaymentModal),
  { ssr: false, loading: () => <PosModalSkeleton /> }
);

const DiscountDialog = dynamic(
  () => import("@/app/components/pos/DiscountDialog").then((mod) => mod.DiscountDialog),
  { ssr: false, loading: () => <PosModalSkeleton /> }
);

const CameraScanDialog = dynamic(
  () => import("@/app/components/pos/CameraScanDialog").then((mod) => mod.CameraScanDialog),
  { ssr: false, loading: () => <PosModalSkeleton /> }
);

const OpenShiftDialog = dynamic(
  () => import("@/app/components/shift/OpenShiftDialog").then((mod) => mod.OpenShiftDialog),
  { ssr: false, loading: () => <PosModalSkeleton /> }
);
const CloseShiftDialog = dynamic(
  () => import("@/app/components/shift/CloseShiftDialog").then((mod) => mod.CloseShiftDialog),
  { ssr: false, loading: () => <PosModalSkeleton /> }
);

const EMPTY_PAYMENT: PaymentDraft = { method: "CASH", cashReceived: 0 };

/** Riwayat transaksi mengikuti aturan peran di routes.tsx. */
const HISTORY_ROUTE = routes.find((route) => route.id === "transactions");

/** Pesanan yang sama menghasilkan kunci yang sama; dipakai agar pesan gagal hilang saat pesanan diubah. */
function cartKey(items: { product_id: string; quantity: number }[]): string {
  return items.map((item) => `${item.product_id}:${item.quantity}`).join("|");
}

/**
 * KasirPage — Kasir layar penuh (papan "Kasir", R4).
 *
 * Kepala (kembali, simbol, cabang), cari atau scan (F1), Barang atau Layanan,
 * chip kategori, kisi produk, dan panel "Pesanan" dengan bayar Tunai atau QRIS (F2). Di
 * bawah 1024 px panel pesanan pindah ke lembar bawah yang dibuka dari bar
 * pesanan. Setelah server mencatat penjualan, layar sukses bayar tampil
 * dengan pratinjau struk 58 mm.
 *
 * Layanan tidak punya stok dan harganya ikut jumlah (SPEC 4.8). Yang ditunggu
 * masuk antrian saat dibayar, dengan nama pelanggan dan janji selesainya.
 *
 * Penjualan butuh shift terbuka (SPEC 4.3). Tanpa shift, dialog Buka shift
 * tampil di atas halaman; cabang penjualan selalu cabang shift itu. Chip shift
 * di kepala membuka Tutup shift. Kalau status shift gagal dimuat, Bayar tetap
 * bisa ditekan dan server yang memutuskan.
 *
 * Promo dipotong otomatis dari yang berjalan di cabang ini (SPEC 4.8). Kalau
 * promonya berubah sebelum dibayar, server menahan penjualan.
 *
 * Diskon dari kasir butuh username dan PIN atasan (papan "MintaDiskon"). Kode
 * persetujuannya terikat ke isi keranjang; lihat useCartDiscount.
 *
 * Hasil bayar yang belum pasti tetap ditandai di dekat Bayar sampai server
 * menjawab (lihat pos-pending-checkout), walau pesanan diubah.
 */
export function KasirPage() {
  const { t, lang } = useTranslation();
  const { user, role, logout } = useAuth();
  const router = useRouter();
  const online = useOnlineStatus();
  const currentShift = useCurrentShift(user?.id ?? null);
  const shiftActions = useShiftActions(user?.id ?? null);
  const { shift } = currentShift;
  const scope = useBranchScope();
  // Null: admin atau pemilik belum memilih cabang; barang dua cabang tidak dicampur.
  const storeNbr = tillBranch({
    shiftStore: shift?.store_nbr ?? null,
    storeNbr: scope.storeNbr,
    branches: scope.branches,
  });
  // Hanya kalau server menjawab "tidak ada shift", bukan selama memuat atau gagal.
  const needsShift = online && shift === null;

  const {
    products,
    isInitialLoading,
    isError,
    refetch,
    dataUpdatedAt,
  } = useProducts(storeNbr ?? undefined, storeNbr !== null);
  const { services, isError: servicesFailed, retry: retryServices } = useServices(storeNbr !== null);
  const servicesHere = useMemo(
    () => (storeNbr === null ? [] : serviceProducts(services ?? [], storeNbr)),
    [services, storeNbr],
  );
  /** Barang dan layanan sekaligus: isi keranjang boleh campur. */
  const everything = useMemo(() => [...products, ...servicesHere], [products, servicesHere]);
  const cart = useCart();
  const promos = useActivePromos(storeNbr);
  /** Isi keranjang dengan promo yang berlaku sekarang; promonya tidak ikut disimpan. */
  const items = useMemo(() => withPromos(cart.items, everything, promos), [cart.items, everything, promos]);
  const cartDiscount = useCartDiscount(items);
  const checkout = useCheckout(storeNbr);
  const ownBranchName = useBranchName(storeNbr);
  const branchName = shift?.branch_name ?? ownBranchName;
  // Kasir menerima cabangnya sendiri, admin dan pemilik semua cabang aktif.
  const branchList = useActiveBranchesQuery(needsShift);
  const { syncWithProducts } = cart;

  // Harga dan versi stok di keranjang mengikuti data produk terbaru (lihat lib/cart-sync.ts).
  useEffect(() => {
    if (everything.length > 0) syncWithProducts(everything);
  }, [everything, syncWithProducts]);

  const [mode, setMode] = useState<"goods" | "services">("goods");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [payment, setPayment] = useState<PaymentDraft>(EMPTY_PAYMENT);
  const [failure, setFailure] = useState<{ view: CheckoutFailure; cart: string } | null>(null);
  const [completedSale, setCompletedSale] = useState<CompletedSale | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focusCashSignal, setFocusCashSignal] = useState(0);
  const [showCashHint, setShowCashHint] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [queueDraft, setQueueDraft] = useState<QueueDraft>(EMPTY_QUEUE);
  const [showQueueErrors, setShowQueueErrors] = useState(false);
  const now = useNow();
  const [focusQueueSignal, setFocusQueueSignal] = useState(0);
  const [closingShift, setClosingShift] = useState(false);
  const [justClosed, setJustClosed] = useState(false);
  /** Naik setiap dialog diskon ditutup, supaya jawaban yang datang terlambat tidak dipakai. */
  const discountRequest = useRef(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const catalog =
    mode === "goods"
      ? { items: products, loading: isInitialLoading, failed: isError, retry: () => void refetch() }
      : { items: servicesHere, loading: services === null, failed: servicesFailed, retry: retryServices };
  const categories = [...new Set(catalog.items.map((product) => product.category))];
  const displayProducts = searchCatalog(catalog.items, searchQuery, selectedCategory);
  const quantityById = useMemo(
    () => new Map(cart.items.map((item) => [item.product_id, item.quantity])),
    [cart.items],
  );
  const discount = cartDiscount.discount;
  const priced = priceDiscount(items, discount?.pcts);
  const summary = {
    ...cart.summary,
    subtotal: priced.subtotal,
    promo: priced.promo,
    discount: priced.amount,
    total: priced.total,
  };
  const discountNeedsApproval = !canGiveDiscount(role);
  const currentCart = cartKey(cart.items);
  const visibleFailure = failure && failure.cart === currentCart ? failure.view : null;
  const notice = pendingNotice(checkout.pending, saleFingerprint(cart.items, payment.method, discount?.pcts));
  const historyHref =
    HISTORY_ROUTE && (!HISTORY_ROUTE.allowedRoles || hasRole(HISTORY_ROUTE.allowedRoles, role))
      ? HISTORY_ROUTE.path
      : null;
  const mobileCartState = getMobileCartBarState(summary);
  // Pesanan kosong atau sudah dibayar: data pelanggan tadi tidak boleh terbawa ke pesanan berikutnya.
  if (items.length === 0 && queueDraft !== EMPTY_QUEUE) {
    setQueueDraft(EMPTY_QUEUE);
    setShowQueueErrors(false);
  }
  const waitMinutes = workMinutes(items);
  const queueProblems = waitMinutes === null ? {} : queueErrors(queueDraft, now);
  const blocked = payBlockReason({
    itemCount: summary.itemCount,
    method: payment.method,
    total: summary.total,
    cashReceived: payment.cashReceived,
    submitting: checkout.isSubmitting,
  });

  const branchText =
    branchName ?? (storeNbr !== null ? t("shell.branch.own", { nbr: storeNbr }) : t(scope.canChoose ? "shell.branch.unpicked" : "shell.branch.unset"));
  const { settings } = useStoreSettings(Boolean(user));
  const receiptHead = useMemo(
    () => receiptStore(settings, { branchName, cashierName: user?.name ?? null }),
    [settings, branchName, user?.name],
  );
  const catalogTime = dataUpdatedAt
    ? new Date(dataUpdatedAt).toLocaleTimeString(lang === "ID" ? "id-ID" : "en-US", { hour: "2-digit", minute: "2-digit" })
    : "";

  const handlePay = async () => {
    if (blocked !== null || completedSale) return;
    if (Object.keys(queueProblems).length > 0) {
      setShowQueueErrors(true);
      setFocusQueueSignal((signal) => signal + 1);
      return;
    }
    // Persetujuan yang baru saja lewat 5 menit: total berubah, jadi kasir melihatnya dulu.
    if (cartDiscount.refresh() !== cartDiscount.state) return;
    // Salin sebelum checkout: processCheckout mengosongkan keranjang setelah berhasil.
    const sale = {
      items,
      method: payment.method,
      cashReceived: payment.method === "CASH" ? payment.cashReceived : 0,
    };
    const attempted = currentCart;
    setFailure(null);
    const result = await checkout.processCheckout(
      sale.items,
      sale.method,
      cart.clearCart,
      discount,
      sale.method === "CASH" ? sale.cashReceived : null,
      promos === null ? null : priced.promo,
      waitMinutes === null ? null : queueRequest(queueDraft),
    );
    if (!result) return;
    if (result.success) {
      // Penjualan membatalkan hitungan laci yang sudah disimpan.
      void currentShift.refresh();
      setCompletedSale(buildCompletedSale(sale, result.data));
      setPayment(EMPTY_PAYMENT);
      setShowCashHint(false);
      setSheetOpen(false);
    } else if (result.outcome === "rejected") {
      // Hasil yang belum pasti dan id yang sudah tercatat tampil lewat `notice`.
      setFailure({ view: result.failure, cart: attempted });
      if (result.kind === "no_shift" || result.kind === "other_branch_shift") void currentShift.refresh();
      if (result.kind === "discount_approval" || result.kind === "discount_mismatch") cartDiscount.reject();
    }
  };

  const closeDiscount = () => {
    discountRequest.current += 1;
    setDiscountOpen(false);
  };

  const submitDiscount = async (
    draft: DiscountDraft,
    approver: { username: string; pin: string },
  ): Promise<ApprovalError | null> => {
    const applied = (next: NonNullable<ReturnType<typeof applyOwnDiscount>>) => {
      cartDiscount.apply(next);
      setFailure(null);
      closeDiscount();
      return null;
    };
    if (!discountNeedsApproval) {
      const own = applyOwnDiscount(items, draft);
      return own ? applied(own) : "unknown";
    }

    const pcts = draftPcts(draft, items);
    if (!pcts) return "unknown";
    const request = discountRequest.current;
    const requestedAt = Date.now();
    try {
      const response = await transactionService.requestDiscountApproval(
        approvalRequest(items, pcts, { ...approver, storeNbr }),
      );
      if (request !== discountRequest.current) return null;
      const result = applyApproval(items, draft, response, requestedAt);
      if (result.kind === "applied") return applied(result.discount);
      void refetch();
      return result.kind;
    } catch (error) {
      const kind = classifyApprovalError(error);
      if (kind === "product_unavailable") void refetch();
      return kind;
    }
  };

  const changePayment = (next: PaymentDraft) => {
    setShowCashHint(false);
    setPayment(next);
  };

  const startNewSale = () => setCompletedSale(null);

  // F1 = cari atau scan, F2 = bayar (papan "Kasir"). Tunai tanpa uang:
  // F2 memindahkan fokus ke kolom uang dan menampilkan kekurangannya.
  const onShortcut = useEffectEvent((e: KeyboardEvent) => {
    if (completedSale) return;
    if (discountOpen || cameraOpen || needsShift || closingShift) {
      if (e.key === "F1" || e.key === "F2") e.preventDefault();
      return;
    }
    if (e.key === "F1") {
      e.preventDefault();
      searchInputRef.current?.focus();
    } else if (e.key === "F2") {
      e.preventDefault();
      if (blocked === "cash_short") {
        setShowCashHint(true);
        setFocusCashSignal((signal) => signal + 1);
        if (!window.matchMedia(MEDIA.lg).matches) setSheetOpen(true);
        return;
      }
      void handlePay();
    }
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onShortcut(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Dari 1024 px panel pesanan selalu tampil di kanan; tutup lembar HP.
  useEffect(() => {
    const desktop = window.matchMedia(MEDIA.lg);
    const onChange = () => {
      if (desktop.matches) setSheetOpen(false);
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  // Scanner barcode mengetik kode lalu Enter: tambahkan barang yang cocok.
  const handleSearchKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    const match = findScanMatch(catalog.items, searchQuery, everything);
    if (!match || !productCardState(match, quantityById.get(match.id) ?? 0).canIncrement) return;
    event.preventDefault();
    cart.addItem(match);
    setSearchQuery("");
  };

  const addScanned = (code: string): ScanResult => {
    const match = findScanned(everything, code);
    if (!match) return { kind: "unknown", code };
    if (!productCardState(match, quantityById.get(match.id) ?? 0).canIncrement) return { kind: "full", name: match.name };
    cart.addItem(match);
    return { kind: "added", name: match.name };
  };

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedCategory("all");
  };

  const panelProps = {
    cart: { ...cart, items, summary },
    discount: cartDiscount.state,
    discountNeedsApproval,
    onOpenDiscount: () => setDiscountOpen(true),
    onRemoveDiscount: cartDiscount.remove,
    online,
    products: everything,
    payment,
    onPaymentChange: changePayment,
    onPay: () => void handlePay(),
    isSubmitting: checkout.isSubmitting,
    failure: visibleFailure,
    pendingNotice: notice,
    onStartNewTransaction: checkout.startNewTransaction,
    historyHref,
    focusCashSignal,
    showCashHint,
    queue:
      waitMinutes === null
        ? null
        : {
            draft: queueDraft,
            onChange: setQueueDraft,
            minutes: waitMinutes,
            errors: showQueueErrors ? queueProblems : {},
            focusSignal: focusQueueSignal,
          },
  };

  let catalogBody;
  if (storeNbr === null && (shift !== undefined || currentShift.isError)) {
    catalogBody = <CatalogEmpty text={t("kasir.catalog.no_branch")} />;
  } else if (catalog.failed && catalog.items.length === 0) {
    catalogBody = (
      <CatalogEmpty text={t("kasir.catalog.error")} action={t("kasir.catalog.retry")} onAction={catalog.retry} />
    );
  } else if (catalog.loading) {
    catalogBody = <CatalogSkeleton label={t("kasir.catalog.loading")} />;
  } else if (catalog.items.length === 0) {
    catalogBody = (
      <CatalogEmpty
        text={t(mode === "goods" ? "kasir.catalog.empty" : "kasir.catalog.empty_services")}
        action={t("kasir.catalog.reload")}
        onAction={catalog.retry}
      />
    );
  } else if (displayProducts.length === 0) {
    catalogBody = (
      <CatalogEmpty text={t("kasir.catalog.no_result")} action={t("kasir.catalog.clear_filter")} onAction={clearFilters} />
    );
  } else {
    catalogBody = (
      <div className={KASIR.card.grid}>
        {displayProducts.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            quantityInCart={quantityById.get(product.id) ?? 0}
            promo={bestPromo(promos, product, product.base_price)}
            onAdd={() => cart.addItem(product)}
            onRemove={() => cart.removeItem(product.id)}
            onQuantity={(quantity) => cart.setQuantity(product.id, quantity)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className={KASIR.shell.page}>
      <header className={KASIR.shell.header}>
        <Link href="/" aria-label={t("kasir.back")} className={KASIR.shell.backButton}>
          <ChevronLeft className={SIZE.iconMd} aria-hidden="true" />
        </Link>
        <RitmaLogo variant="symbol" className={KASIR.shell.symbol} />
        <div className="min-w-0">
          <h1 className={KASIR.shell.title}>{t("kasir.title")}</h1>
          <p className={KASIR.shell.subtitle}>{branchText}</p>
        </div>
        <div className={KASIR.shell.headerEnd}>
          {!online && (
            <span className={cn(KASIR.shell.statusChip, KASIR.shell.statusOffline)}>
              <WifiOff className={SIZE.iconSm} aria-hidden="true" />
              {t("kasir.offline_chip")}
            </span>
          )}
          {online && shift && (
            <button
              type="button"
              onClick={() => setClosingShift(true)}
              aria-haspopup="dialog"
              className={cn(KASIR.shell.shiftChip, shift.counted_at && KASIR.shell.shiftChipPending)}
            >
              <span aria-hidden="true" className={KASIR.shell.shiftDot} />
              {shift.counted_at ? (
                t("kasir.shift.resume")
              ) : (
                <>
                  <span className="hidden sm:inline">
                    {t("kasir.shift.since", { time: formatClock(wibMinutes(shift.start_time), lang) })} ·
                  </span>
                  {t("kasir.shift.close")}
                </>
              )}
            </button>
          )}
        </div>
      </header>

      <div className={KASIR.shell.body}>
        <section aria-label={t("kasir.catalog.label")} className={KASIR.shell.catalog}>
          {!online && (
            <p role="status" className={cn(KASIR.note.base, KASIR.note.danger)}>
              {t("kasir.offline")}
            </p>
          )}
          {online && currentShift.isError && shift === undefined && (
            <div role="status" className={cn(KASIR.note.base, KASIR.note.warning)}>
              <span>{t("kasir.shift.error")}</span>
              <button
                type="button"
                onClick={() => void currentShift.refresh()}
                disabled={currentShift.isFetching}
                className={KASIR.note.action}
              >
                {t("kasir.catalog.retry")}
              </button>
            </div>
          )}
          {online && isError && products.length > 0 && (
            <div role="status" className={cn(KASIR.note.base, KASIR.note.warning)}>
              <span>{t("kasir.catalog.stale", { time: catalogTime })}</span>
              <button type="button" onClick={() => void refetch()} className={KASIR.note.action}>
                {t("kasir.catalog.retry")}
              </button>
            </div>
          )}

          <div className={KASIR.search.row}>
            <label className={KASIR.search.field}>
              <Search className={SIZE.iconMd} aria-hidden="true" />
              <span className="sr-only">{t("kasir.search.label")}</span>
              <input
                ref={searchInputRef}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={handleSearchKey}
                placeholder={t("kasir.search.label")}
                aria-keyshortcuts="F1"
                className={KASIR.search.input}
              />
              <kbd className={KASIR.search.kbd}>F1</kbd>
            </label>
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              aria-label={t("kasir.camera.open")}
              className={KASIR.search.camera}
            >
              <ScanBarcode className={SIZE.iconMd} aria-hidden="true" />
            </button>
          </div>

          {storeNbr !== null && <QueueStrip storeNbr={storeNbr} />}

          <div role="group" aria-label={t("kasir.mode.label")} className={KASIR.search.modes}>
            {(["goods", "services"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value);
                  setSelectedCategory("all");
                }}
                className={cn(KASIR.search.mode, mode === value && KASIR.search.modeActive)}
              >
                {t(value === "goods" ? "kasir.mode.goods" : "kasir.mode.services")}
              </button>
            ))}
          </div>

          {categories.length > 0 && (
            <div role="group" aria-label={t("kasir.categories")} className={KASIR.search.chips}>
              {["all", ...categories].map((category) => {
                const active = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCategory(category)}
                    className={cn(KASIR.search.chip, active ? KASIR.search.chipActive : KASIR.search.chipInactive)}
                  >
                    {category === "all" ? t("kasir.category.all") : category}
                  </button>
                );
              })}
            </div>
          )}

          {catalogBody}
        </section>

        <aside aria-label={t("kasir.order.title")} className={KASIR.shell.aside}>
          <CartPanel {...panelProps} variant="aside" />
        </aside>
      </div>

      {/* HP dan tablet: bar pesanan di bawah membuka lembar pesanan. */}
      <div className={cn(Z.header, KASIR.mobile.bar)}>
        <div className={KASIR.mobile.barRow}>
          <div className="min-w-0">
            <p className={KASIR.mobile.barLabel}>
              {t("kasir.order.title")} · {t("kasir.order.items", { count: mobileCartState.itemCount })}
            </p>
            <p className={KASIR.mobile.barTotal}>{formatRupiah(mobileCartState.total)}</p>
          </div>
          <button
            type="button"
            disabled={mobileCartState.disabled}
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            className={KASIR.mobile.barButton}
          >
            {mobileCartState.disabled ? t("kasir.bar.empty") : t("kasir.bar.open")}
          </button>
        </div>
      </div>

      <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className={cn(Z.overlay, KASIR.mobile.overlay)} />
          <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, KASIR.mobile.sheet)}>
            <div className={KASIR.mobile.sheetTop}>
              <span className={KASIR.mobile.sheetHandle} aria-hidden="true" />
              <Dialog.Close asChild>
                <button type="button" aria-label={t("kasir.sheet.close")} className={KASIR.mobile.sheetClose}>
                  <X className={SIZE.iconMd} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Title className="sr-only">{t("kasir.order.title")}</Dialog.Title>
            <div className={KASIR.mobile.sheetBody}>
              <CartPanel {...panelProps} variant="sheet" />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {cameraOpen && <CameraScanDialog onCode={addScanned} onClose={() => setCameraOpen(false)} />}
      {discountOpen && (
        <DiscountDialog
          items={items}
          initialDraft={
            cartDiscount.state.status === "applied"
              ? cartDiscount.state.discount.draft
              : cartDiscount.state.status === "dropped"
                ? cartDiscount.state.draft
                : EMPTY_DRAFT
          }
          needsApproval={discountNeedsApproval}
          cashierName={user?.name ?? null}
          onSubmit={submitDiscount}
          onClose={closeDiscount}
        />
      )}

      {needsShift && !completedSale && (
        <OpenShiftDialog
          cashierName={user?.name ?? null}
          ownBranch={storeNbr ?? user?.storeNbr ?? null}
          canPickBranch={hasRole(ROLE_SETS.adminOwner, role)}
          branches={branchList.data?.map((branch) => ({ storeNbr: branch.store_nbr, name: branch.name })) ?? null}
          branchesFailed={branchList.isError}
          onRetryBranches={() => void branchList.refetch()}
          justClosed={justClosed}
          onOpen={async (branch, opening) => {
            const answer = await shiftActions.open(branch, opening);
            if (!answer.ok) return answer.failure;
            setJustClosed(false);
            // Shift lama bisa ditutup dari Shift & kas selagi dialognya terbuka di sini.
            setClosingShift(false);
            return null;
          }}
          onBack={() => router.push("/")}
          onLogout={() => void logout()}
        />
      )}

      {closingShift && shift && (
        <CloseShiftDialog
          shift={shift}
          actions={shiftActions}
          onDismiss={() => setClosingShift(false)}
          onClosed={() => {
            setClosingShift(false);
            setJustClosed(true);
          }}
        />
      )}

      {completedSale && (
        <PaymentModal
          sale={completedSale}
          store={receiptHead}
          autoPrint={settings?.receipt_auto_print ?? false}
          onClose={startNewSale}
          returnFocusRef={searchInputRef}
        />
      )}
      {/* The app's notices live in the header, which this full-screen page does not have. */}
      <Toaster position="top-right" richColors />
    </div>
  );
}

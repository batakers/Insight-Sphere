"use client";

/**
 * Riwayat transaksi (SPEC 7 Tahap 2), on real data only: `GET /transactions/history`
 * for one WIB day or one shift (`?shift=`), filtered and counted by the server, and
 * `GET /transactions/{id}` for the panel. A cashier only gets their own sales,
 * and the sale of a colleague by its full receipt number to refund it (SPEC 4.4).
 */
import { Suspense, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { RevealItem } from "@/app/components/motion/Reveal";
import { Tabs, TabsContent } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { usePageOfBranch, useScopedFilter } from "@/app/hooks/useBranchScope";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useRiwayatData, useShiftOfAddress, useTransactionDetail } from "@/app/hooks/useRiwayatData";
import { useStoreSettings } from "@/app/hooks/useStoreSettings";
import { useTodayWib } from "@/app/hooks/useShiftKasData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibDate, wibMinutes } from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { formatNumber } from "@/app/lib/format";
import { completedSaleFromDetail } from "@/app/lib/pos-completed-sale";
import { printReceipt, receiptHtml, refundReceiptHtml } from "@/app/lib/print-receipt";
import { receiptLink, whatsappReceiptUrl } from "@/app/lib/receipt-share";
import { receiptStore } from "@/app/lib/toko-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import {
  buildTransactionRows,
  DEFAULT_RIWAYAT_FILTER,
  isNarrowed,
  pageWindow,
  riwayatEmptyKind,
  shiftIdFrom,
  type RiwayatFilter,
  type RiwayatRow,
  type RiwayatTab,
} from "@/app/lib/riwayat-view";
import { dayBefore, shiftScreen } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { transactionService } from "@/app/services/transactionService";
import type { TransactionDetail } from "@/app/types/pos";
import { ListCard } from "../ListCard";
import { RefundDialog } from "../riwayat/RefundDialog";
import { RiwayatHeader } from "../riwayat/RiwayatHeader";
import { RiwayatList } from "../riwayat/RiwayatList";
import { RiwayatPanel } from "../riwayat/RiwayatPanel";
import { RiwayatEmpty } from "../riwayat/RiwayatStates";
import { RiwayatTable } from "../riwayat/RiwayatTable";
import { RiwayatToolbar } from "../riwayat/RiwayatToolbar";
import { branchLabel, cashierLabel, shortDate } from "../shift-kas/shift-text";
import { ShiftErrorNote } from "../shift-kas/ShiftStates";

export function TransactionHistoryPage() {
  return (
    <Suspense fallback={null}>
      <RiwayatOfAddress />
    </Suspense>
  );
}

/** "Transaksi shift ini" in Shift & kas comes here as `?shift=<id>`. */
function RiwayatOfAddress() {
  const shiftId = shiftIdFrom(useSearchParams().get("shift"));
  return <RiwayatView key={shiftId ?? "day"} shiftId={shiftId} />;
}

/** The page fetches; the components only receive data. */
function RiwayatView({ shiftId }: { shiftId: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, role } = useAuth();
  const { settings } = useStoreSettings(Boolean(user) && !isDemoDataEnabled());
  const { t, lang } = useTranslation();
  const demo = isDemoDataEnabled();
  const docked = useBreakpoint("xl");
  const today = useTodayWib();
  const mine = !demo && !hasRole(ROLE_SETS.adminOwner, role);
  const selfId = user?.id ?? null;

  // null follows today, also past midnight.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day = pickedDay ?? today;
  const [filter, patchFilter] = useScopedFilter(DEFAULT_RIWAYAT_FILTER);
  const [page, setPage] = usePageOfBranch(filter.storeNbr);
  // The opened sale stays known while the sheet closes, and on another page of the list.
  const [opened, setOpened] = useState<RiwayatRow | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  // `sale` null: the receipt number is asked first.
  const [refund, setRefund] = useState<{ sale: TransactionDetail | null } | null>(null);
  const queryClient = useQueryClient();

  const live = useRiwayatData({ day, today, shiftId, selfId, filter, page, enabled: demo || Boolean(user) });
  const { data } = live;
  const shift = useShiftOfAddress(demo ? null : shiftId, selfId);
  const sold = useTransactionDetail(opened?.id ?? null, selfId);

  const rows = useMemo(() => buildTransactionRows(data?.items ?? []), [data]);
  const shownPage = pageWindow(data?.total ?? 0, page);
  // Fewer sales than before: a page that no longer exists becomes the last one.
  if (data && !live.isPrevious && page > shownPage.pageCount) setPage(shownPage.pageCount);

  const screen =
    !demo && !user
      ? "loading"
      : shiftScreen({ hasData: data != null, isLoading: live.isLoading, isError: live.isError });
  const inDay = data?.counts.all ?? 0;
  const emptyKind = riwayatEmptyKind({ inDay, matching: data?.total ?? 0 }, filter);
  const hasRows = screen === "data" && (inDay > 0 || (data?.counts.refund ?? 0) > 0);
  const narrowed =
    data && hasRows && !live.isPrevious && isNarrowed(filter)
      ? { shown: data.total, total: data.counts[filter.tab] }
      : null;

  const updateFilter = (patch: Partial<RiwayatFilter>) => {
    patchFilter(patch);
    setPage(1);
  };
  const clearFilters = () => updateFilter({ query: "", cashierId: null, ...(inDay === 0 ? { storeNbr: null } : {}) });
  const showDay = (next: string) => {
    setPickedDay(next === today ? null : next);
    setPage(1);
    setPanelOpen(false);
  };
  const openSale = (id: string) => {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) return;
    setOpened(row);
    setPanelOpen(true);
  };
  const selectedId = panelOpen ? (opened?.id ?? null) : null;

  const branches = (data?.branches ?? []).map((branch) => ({ storeNbr: branch.store_nbr, name: branch.name }));
  const cashiers = data?.cashiers ?? [];
  const chosenBranch = branches.find((option) => option.storeNbr === filter.storeNbr);
  const chosenCashier = cashiers.find((option) => option.id === filter.cashierId);
  const filterSummary = [
    filter.query.trim() ? `“${filter.query.trim()}”` : null,
    chosenBranch ? branchLabel(t, chosenBranch) : null,
    chosenCashier ? cashierLabel(t, { cashier: chosenCashier.name }) : null,
  ]
    .filter((part): part is string => part != null)
    .join(" · ");
  const lastUpdated =
    data && live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;
  const shiftFacts = !shiftId
    ? null
    : shift
      ? t("riwayat.shift.facts", {
          cashier: cashierLabel(t, { cashier: shift.cashier_name }),
          date: shortDate(wibDate(shift.start_time), lang),
        })
      : t("riwayat.shift.unknown");

  // The same 58 mm receipt as the success screen, from what the server recorded.
  const reprint = (detail: TransactionDetail) =>
    printReceipt(
      receiptHtml(
        t,
        lang,
        completedSaleFromDetail(detail),
        receiptStore(settings, { branchName: detail.branch_name, cashierName: detail.printed_name }),
        new Date(),
      ),
    );

  const panel = (
    <RiwayatPanel
      sale={
        opened
          ? {
              row: opened,
              detail: sold.detail,
              detailFailed: sold.isError,
              retrying: sold.isRetrying,
              onRetry: sold.retry,
              onClose: () => setPanelOpen(false),
              onPrint: reprint,
              shareUrl: (detail) =>
                whatsappReceiptUrl({
                  store: receiptStore(settings, { branchName: null, cashierName: null }).storeName ?? "",
                  link: receiptLink(window.location.origin, detail.receipt_code ?? ""),
                  phone: detail.queue?.customer_phone ?? null,
                }),
              onRefund: mine || demo ? null : (sale) => setRefund({ sale }),
            }
          : null
      }
      open={panelOpen}
      onClose={() => setPanelOpen(false)}
      docked={docked}
    />
  );

  return (
    <div className={RIWAYAT.page}>
      <div className={cn(RIWAYAT.layout, docked && panelOpen && RIWAYAT.layoutWithPanel)}>
        <div className={RIWAYAT.main}>
          <RiwayatHeader
            day={day}
            summary={data && hasRows ? data.summary : null}
            pending={screen === "loading"}
            mine={mine}
            shift={shiftFacts}
            showDemoChip={demo}
            refreshing={live.isRetrying}
            onRefund={demo ? null : () => setRefund({ sale: null })}
          />

          {live.isError ? (
            <ShiftErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={live.isRetrying} />
          ) : null}

          <Tabs value={filter.tab} onValueChange={(tab) => updateFilter({ tab: tab as RiwayatTab })} className={RIWAYAT.main}>
            <RiwayatToolbar
              filter={filter}
              counts={data?.counts ?? null}
              mine={mine}
              branches={branches}
              cashiers={cashiers}
              day={day}
              today={today}
              narrowed={narrowed}
              onQuery={(query) => updateFilter({ query })}
              onBranch={(storeNbr) => updateFilter({ storeNbr })}
              onCashier={(cashierId) => updateFilter({ cashierId })}
              onDay={showDay}
              onLeaveShift={shiftId ? () => router.replace(pathname) : null}
            />

            <TabsContent value={filter.tab} tabIndex={-1} hidden={screen === "error"}>
              <ListCard
                label={t("riwayat.page.label")}
                loading={screen === "data" ? null : t("riwayat.loading")}
                stale={live.isPrevious || live.isRetrying}
                empty={
                  <RiwayatEmpty
                    kind={emptyKind ?? "day"}
                    tab={filter.tab}
                    isToday={day === today}
                    inShift={shiftId != null}
                    filterSummary={filterSummary || null}
                    onClearFilters={clearFilters}
                    onShowAll={() => updateFilter({ tab: "all" })}
                    onOtherDay={() => showDay(day === today ? dayBefore(today) : today)}
                  />
                }
                slice={{ ...shownPage, total: data?.total ?? 0 }}
                onPage={setPage}
              >
                <RevealItem className="hidden md:block">
                  <RiwayatTable
                    rows={rows}
                    day={day}
                    mine={mine}
                    selectedId={selectedId}
                    onSelect={openSale}
                    compact={!docked || panelOpen}
                  />
                </RevealItem>
                <div className="md:hidden">
                  <RiwayatList rows={rows} day={day} mine={mine} selectedId={selectedId} onSelect={openSale} />
                </div>
              </ListCard>
            </TabsContent>
          </Tabs>
        </div>

        {panel}
      </div>

      {refund ? (
        <RefundDialog
          sale={refund.sale}
          needsApproval={mine}
          onFind={(number) => transactionService.fetchByNumber(number)}
          onSubmit={async (sale, request) => {
            const recorded = await transactionService.createRefund(sale.id, request);
            // Riwayat, stok, dan laci shift berubah bersamaan.
            void queryClient.invalidateQueries();
            return recorded;
          }}
          onPrint={(sale, recorded) => {
            const showCashier = settings?.receipt_show_cashier !== false;
            return printReceipt(refundReceiptHtml(t, lang, sale, recorded, new Date(), showCashier));
          }}
          onClose={() => setRefund(null)}
        />
      ) : null}
      <span className="sr-only" aria-live="polite">
        {data && hasRows && !emptyKind && !live.isPrevious
          ? t("riwayat.filter.count", { shown: formatNumber(data.total), total: formatNumber(inDay) })
          : ""}
      </span>
    </div>
  );
}

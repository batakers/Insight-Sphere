"use client";

/**
 * Riwayat transaksi (SPEC 7 Tahap 2), on real data only: one WIB day of
 * `GET /transactions/` for admin and owner, or `GET /transactions/mine` for a
 * cashier, with the names from the account and branch lists.
 *
 * Waiting for the backend, so not shown (SPEC 4.10):
 * - "Barang": the list answers without items, and there is no detail endpoint;
 * - "Tunai · kembalian": the money received is not stored;
 * - "Cetak ulang struk": needs both of the above;
 * - "Refund" (tab, mark, and button): Tahap 3;
 * - "Antrian" (mark, timeline, and customer): Tahap 4.
 */
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/app/context/AuthContext";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useRiwayatData } from "@/app/hooks/useRiwayatData";
import { useTodayWib } from "@/app/hooks/useShiftKasData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { formatNumber } from "@/app/lib/format";
import { pageOf } from "@/app/lib/pengguna-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import {
  buildTransactionRows,
  cashierChoices,
  DEFAULT_RIWAYAT_FILTER,
  filterTransactions,
  isNarrowed,
  RIWAYAT_RULES,
  riwayatEmptyKind,
  summarizeTransactions,
  transactionCounts,
  type RiwayatBranch,
  type RiwayatFilter,
  type RiwayatUser,
} from "@/app/lib/riwayat-view";
import { branchChoices, shiftScreen } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import type { TransactionListItem } from "@/app/types/pos";
import { PenggunaPager } from "../pengguna/PenggunaStates";
import { RiwayatHeader } from "../riwayat/RiwayatHeader";
import { RiwayatList } from "../riwayat/RiwayatList";
import { RiwayatPanel } from "../riwayat/RiwayatPanel";
import { RiwayatEmpty, RiwayatSkeleton } from "../riwayat/RiwayatStates";
import { RiwayatTable } from "../riwayat/RiwayatTable";
import { RiwayatToolbar } from "../riwayat/RiwayatToolbar";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";
import { ShiftErrorNote, ShiftNote } from "../shift-kas/ShiftStates";

const RESULTS_ID = "riwayat-results";

interface DemoData {
  transactions: TransactionListItem[];
  users: RiwayatUser[];
  branches: RiwayatBranch[];
}

/** The page fetches; the components only receive data. Sample sales appear only when `isDemoDataEnabled()`. */
export function TransactionHistoryPage() {
  const { user, role } = useAuth();
  const { t, lang } = useTranslation();
  const demo = isDemoDataEnabled();
  const docked = useBreakpoint("xl");
  const today = useTodayWib();
  const mine = !demo && !hasRole(ROLE_SETS.adminOwner, role);

  // null follows today, also past midnight.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day = pickedDay ?? today;

  const [demoData, setDemoData] = useState<DemoData | null>(null);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/transactions").then(
      ({ DEMO_TRANSACTIONS, DEMO_TRANSACTION_USERS, DEMO_TRANSACTION_BRANCHES }) => {
        if (!cancelled) {
          setDemoData({
            transactions: DEMO_TRANSACTIONS,
            users: DEMO_TRANSACTION_USERS,
            branches: DEMO_TRANSACTION_BRANCHES,
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const live = useRiwayatData({
    day,
    today,
    scope: mine ? "mine" : "all",
    selfId: user?.id ?? null,
    enabled: !demo && Boolean(user),
  });
  const transactions = useMemo(
    () => (demo ? (demoData?.transactions.filter((sale) => sale.date === day) ?? null) : live.transactions),
    [demo, demoData, live.transactions, day],
  );
  // A cashier only sees their own sales, so the only name needed is their own.
  const users = useMemo<RiwayatUser[]>(() => {
    if (demo) return demoData?.users ?? [];
    if (mine) return user ? [{ id: user.id, full_name: user.name, username: user.username }] : [];
    return live.users;
  }, [demo, demoData, mine, user, live.users]);
  const branches = demo ? demoData?.branches : live.branches;
  const truncated = !demo && live.truncated;
  const isRetrying = !demo && live.isRetrying;
  const showErrorNote = !demo && live.isError;
  const screen =
    !demo && !user
      ? "loading"
      : shiftScreen({
          hasData: transactions != null,
          isLoading: demo ? demoData == null : live.isLoading,
          isError: showErrorNote,
        });

  const rows = useMemo(
    () => (transactions ? buildTransactionRows({ transactions, users, branches: branches ?? [] }) : []),
    [transactions, users, branches],
  );
  const counts = useMemo(() => transactionCounts(rows), [rows]);

  const [filter, setFilter] = useState<RiwayatFilter>(DEFAULT_RIWAYAT_FILTER);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const updateFilter = (patch: Partial<RiwayatFilter>) => {
    setFilter((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const clearFilters = () => updateFilter({ query: "", storeNbr: null, cashierId: null });
  const showDay = (next: string) => {
    setPickedDay(next === today ? null : next);
    setPage(1);
    setSelectedId(null);
  };

  const deferredQuery = useDeferredValue(filter.query);
  const activeFilter = useMemo(() => ({ ...filter, query: deferredQuery }), [filter, deferredQuery]);
  const shown = useMemo(() => filterTransactions(rows, activeFilter), [rows, activeFilter]);
  const slice = pageOf(shown, page, RIWAYAT_RULES.pageSize);
  const branchOptions = useMemo(
    () => branchChoices(branches ?? [], rows, filter.storeNbr),
    [branches, rows, filter.storeNbr],
  );
  const cashierOptions = useMemo(
    () => cashierChoices(rows, users, filter.cashierId),
    [rows, users, filter.cashierId],
  );
  const emptyKind = riwayatEmptyKind(rows, activeFilter, shown.length);
  const selectedRow = rows.find((row) => row.id === selectedId) ?? null;
  const hasRows = screen === "data" && rows.length > 0;
  const narrowed = hasRows && isNarrowed(activeFilter) ? { shown: shown.length, total: counts[activeFilter.tab] } : null;

  const chosenBranch = branchOptions.find((option) => option.storeNbr === filter.storeNbr);
  const chosenCashier = cashierOptions.find((option) => option.id === filter.cashierId);
  const filterSummary = [
    filter.query.trim() ? `“${filter.query.trim()}”` : null,
    chosenBranch ? branchLabel(t, chosenBranch) : null,
    chosenCashier ? cashierLabel(t, { cashier: chosenCashier.name }) : null,
  ]
    .filter((part): part is string => part != null)
    .join(" · ");
  const lastUpdated =
    transactions && live.updatedAt != null
      ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang)
      : null;

  const panel = <RiwayatPanel row={selectedRow} onClose={() => setSelectedId(null)} docked={docked} />;

  return (
    <div className={RIWAYAT.page}>
      <div className={cn(RIWAYAT.layout, docked && selectedRow && RIWAYAT.layoutWithPanel)}>
        <div className={RIWAYAT.main}>
          <RiwayatHeader
            day={day}
            summary={hasRows ? summarizeTransactions(rows) : null}
            mine={mine}
            partial={truncated}
            showDemoChip={demo}
            refreshing={isRetrying}
          />

          {showErrorNote ? (
            <ShiftErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={isRetrying} />
          ) : null}
          {screen === "data" && truncated ? (
            <ShiftNote text={t("riwayat.truncated", { count: formatNumber(rows.length) })} />
          ) : null}

          <RiwayatToolbar
            panelId={RESULTS_ID}
            filter={filter}
            counts={screen === "data" ? counts : null}
            mine={mine}
            branches={branchOptions}
            cashiers={cashierOptions}
            day={day}
            today={today}
            narrowed={narrowed}
            onTab={(tab) => updateFilter({ tab })}
            onQuery={(query) => updateFilter({ query })}
            onBranch={(storeNbr) => updateFilter({ storeNbr })}
            onCashier={(cashierId) => updateFilter({ cashierId })}
            onDay={showDay}
          />

          <section
            id={RESULTS_ID}
            role="tabpanel"
            aria-labelledby={`${RESULTS_ID}-tab-${filter.tab}`}
            aria-busy={isRetrying}
            hidden={screen === "error"}
            className={cn(RIWAYAT.card, isRetrying && RIWAYAT.stale)}
          >
            {screen !== "data" ? (
              <RiwayatSkeleton />
            ) : emptyKind ? (
              <RiwayatEmpty
                kind={emptyKind}
                tab={filter.tab}
                isToday={day === today}
                filterSummary={filterSummary || null}
                onClearFilters={clearFilters}
                onShowAll={() => updateFilter({ tab: "all" })}
              />
            ) : (
              <>
                <div className="hidden md:block">
                  <RiwayatTable
                    rows={slice.items}
                    mine={mine}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    compact={!docked || selectedRow != null}
                  />
                </div>
                <div className="md:hidden">
                  <RiwayatList rows={slice.items} mine={mine} selectedId={selectedId} onSelect={setSelectedId} />
                </div>
                <PenggunaPager
                  label={t("riwayat.page.label")}
                  from={slice.from}
                  to={slice.to}
                  total={slice.total}
                  page={slice.page}
                  pageCount={slice.pageCount}
                  onPage={setPage}
                />
              </>
            )}
          </section>
        </div>

        {docked ? panel : null}
      </div>

      {docked ? null : panel}
      <span className="sr-only" aria-live="polite">
        {hasRows && !emptyKind
          ? t("riwayat.filter.count", { shown: formatNumber(shown.length), total: formatNumber(rows.length) })
          : ""}
      </span>
    </div>
  );
}

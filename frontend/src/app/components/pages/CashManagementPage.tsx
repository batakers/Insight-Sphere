"use client";

/**
 * Shift & kas (SPEC 7 Tahap 2, "Manajemen Kas"), on real data only:
 * `GET /finance/cash-sessions` for one WIB day, with the names from the
 * account and branch lists.
 *
 * Waiting for the backend, so not shown (SPEC 4.10):
 * - "Kas kecil": petty cash can only be posted, there is no list of it yet;
 * - "Catatan" on a difference and "Tandai sudah dicek": no field for either;
 * - cash sales, petty cash, and refunds of a shift as separate lines, and the
 *   expected money of a shift that is still open;
 * - "Buka shift" / "Tutup shift": they come with the change that links Kasir
 *   sales to the open shift. Until then every closed shift would show a false
 *   difference, which is also why the page carries a warning.
 */
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/app/context/AuthContext";
import { useShiftKasData, useTodayWib } from "@/app/hooks/useShiftKasData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import type { CashSessionResponse } from "@/app/lib/finance-client";
import { formatNumber } from "@/app/lib/format";
import { useBreakpoint } from "@/app/lib/responsive";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import {
  branchChoices,
  buildShiftRows,
  DEFAULT_SHIFT_FILTER,
  filterShifts,
  isFiltered,
  shiftEmptyKind,
  shiftScreen,
  summarizeShifts,
  tabCounts,
  type ShiftBranch,
  type ShiftFilter,
  type ShiftUser,
} from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { branchLabel } from "../shift-kas/shift-text";
import { ShiftHeader } from "../shift-kas/ShiftHeader";
import { ShiftList } from "../shift-kas/ShiftList";
import { ShiftPanel } from "../shift-kas/ShiftPanel";
import { ShiftEmpty, ShiftErrorNote, ShiftNote, ShiftSkeleton } from "../shift-kas/ShiftStates";
import { ShiftTable } from "../shift-kas/ShiftTable";
import { ShiftToolbar } from "../shift-kas/ShiftToolbar";

const RESULTS_ID = "shift-kas-results";

interface DemoData {
  sessions: CashSessionResponse[];
  users: ShiftUser[];
  branches: ShiftBranch[];
}

/**
 * The page fetches; the components only receive data. Sample shifts appear
 * only when `isDemoDataEnabled()`. Admin and owner only (`routes.tsx`): the
 * API still gives a cashier every shift of the branch, not just their own.
 */
export function CashManagementPage() {
  const { user } = useAuth();
  const { t, lang } = useTranslation();
  const demo = isDemoDataEnabled();
  const docked = useBreakpoint("xl");
  const today = useTodayWib();

  // null follows today, also past midnight.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day = pickedDay ?? today;

  const [demoData, setDemoData] = useState<DemoData | null>(null);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/cash-management").then(({ DEMO_CASH_SESSIONS, DEMO_CASH_USERS, DEMO_CASH_BRANCHES }) => {
      if (!cancelled) {
        setDemoData({ sessions: DEMO_CASH_SESSIONS, users: DEMO_CASH_USERS, branches: DEMO_CASH_BRANCHES });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const live = useShiftKasData(day, today, !demo && Boolean(user));
  const sessions = demo ? (demoData?.sessions ?? null) : live.sessions;
  const users = demo ? demoData?.users : live.users;
  const branches = demo ? demoData?.branches : live.branches;
  const isRetrying = !demo && live.isRetrying;
  const showErrorNote = !demo && live.isError;
  const screen =
    !demo && !user
      ? "loading"
      : shiftScreen({
          hasData: sessions != null,
          isLoading: demo ? demoData == null : live.isLoading,
          isError: showErrorNote,
        });

  const rows = useMemo(
    () => (sessions ? buildShiftRows({ sessions, users: users ?? [], branches: branches ?? [], day, today }) : []),
    [sessions, users, branches, day, today],
  );
  const counts = useMemo(() => tabCounts(rows), [rows]);

  const [filter, setFilter] = useState<ShiftFilter>(DEFAULT_SHIFT_FILTER);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const updateFilter = (patch: Partial<ShiftFilter>) => setFilter((current) => ({ ...current, ...patch }));
  const clearFilters = () => updateFilter({ query: "", storeNbr: null });
  const showDay = (next: string) => {
    setPickedDay(next === today ? null : next);
    setSelectedId(null);
  };

  const deferredQuery = useDeferredValue(filter.query);
  const activeFilter = useMemo(() => ({ ...filter, query: deferredQuery }), [filter, deferredQuery]);
  const shown = useMemo(() => filterShifts(rows, activeFilter), [rows, activeFilter]);
  const options = useMemo(() => branchChoices(branches ?? [], rows, filter.storeNbr), [branches, rows, filter.storeNbr]);
  const emptyKind = shiftEmptyKind(rows, activeFilter, shown.length);
  const selectedRow = rows.find((row) => row.id === selectedId) ?? null;
  const hasRows = screen === "data" && rows.length > 0;
  const narrowed = hasRows && isFiltered(activeFilter) ? { shown: shown.length, total: counts[activeFilter.tab] } : null;

  const chosenBranch = options.find((option) => option.storeNbr === filter.storeNbr);
  const filterSummary = [
    filter.query.trim() ? `“${filter.query.trim()}”` : null,
    chosenBranch ? branchLabel(t, chosenBranch) : null,
  ]
    .filter((part): part is string => part != null)
    .join(" · ");
  const lastUpdated =
    sessions && live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;

  const panel = <ShiftPanel row={selectedRow} day={day} onClose={() => setSelectedId(null)} docked={docked} />;

  return (
    <div className={SHIFT_KAS.page}>
      <div className={cn(SHIFT_KAS.layout, docked && selectedRow && SHIFT_KAS.layoutWithPanel)}>
        <div className={SHIFT_KAS.main}>
          <ShiftHeader
            day={day}
            summary={hasRows ? summarizeShifts(rows) : null}
            showDemoChip={demo}
            refreshing={isRetrying}
          />

          {showErrorNote ? (
            <ShiftErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={isRetrying} />
          ) : null}
          {!demo && screen === "data" && counts.closed > 0 ? <ShiftNote text={t("shiftkas.unlinked")} /> : null}
          {!demo && screen === "data" && live.truncated ? <ShiftNote text={t("shiftkas.truncated")} /> : null}

          <ShiftToolbar
            panelId={RESULTS_ID}
            filter={filter}
            counts={screen === "data" ? counts : null}
            branches={options}
            day={day}
            today={today}
            narrowed={narrowed}
            onTab={(tab) => updateFilter({ tab })}
            onQuery={(query) => updateFilter({ query })}
            onBranch={(storeNbr) => updateFilter({ storeNbr })}
            onDay={showDay}
          />

          <section
            id={RESULTS_ID}
            role="tabpanel"
            aria-labelledby={`${RESULTS_ID}-tab-${filter.tab}`}
            aria-busy={isRetrying}
            hidden={screen === "error"}
            className={cn(SHIFT_KAS.card, isRetrying && SHIFT_KAS.stale)}
          >
            {screen !== "data" ? (
              <ShiftSkeleton />
            ) : emptyKind ? (
              <ShiftEmpty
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
                  <ShiftTable
                    rows={shown}
                    day={day}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    compact={docked && selectedRow != null}
                  />
                </div>
                <div className="md:hidden">
                  <ShiftList rows={shown} day={day} selectedId={selectedId} onSelect={setSelectedId} />
                </div>
              </>
            )}
          </section>
        </div>

        {docked ? panel : null}
      </div>

      {docked ? null : panel}
      <span className="sr-only" aria-live="polite">
        {hasRows && !emptyKind
          ? t("shiftkas.filter.count", { shown: formatNumber(shown.length), total: formatNumber(rows.length) })
          : ""}
      </span>
    </div>
  );
}

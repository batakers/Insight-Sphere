"use client";

/**
 * Shift & kas (SPEC 4.3): the shifts and the petty cash of one WIB day.
 * Admin and owner see every branch and mark a closed shift as checked; the
 * server gives a cashier only their own shifts.
 *
 * On the board but not here yet (SPEC 4.10):
 * - "Transaksi shift ini": Riwayat Transaksi cannot filter by shift yet (T2-18);
 * - "Refund tunai": refunds come in Tahap 3.
 */
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { RevealItem } from "@/app/components/motion/Reveal";
import { useSortedRows } from "@/app/components/ui/data-table";
import { Tabs, TabsContent } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { useScopedFilter } from "@/app/hooks/useBranchScope";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useShiftActions } from "@/app/hooks/useShift";
import { useShiftKasData, useShiftPetty, useTodayWib } from "@/app/hooks/useShiftKasData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import type { CashSessionResponse, PettyCashResponse } from "@/app/lib/finance-client";
import { formatNumber } from "@/app/lib/format";
import { useBreakpoint } from "@/app/lib/responsive";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import {
  branchChoices,
  buildPettyRows,
  buildShiftRows,
  dayBefore,
  DEFAULT_SHIFT_FILTER,
  filterShifts,
  isFiltered,
  shiftEmptyKind,
  rowsOfBranch,
  shiftScreen,
  summarizeShifts,
  tabCounts,
  type ShiftBranch,
  type ShiftTab,
} from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { CloseShiftDialog } from "../shift/CloseShiftDialog";
import { ListCard } from "../ListCard";
import { Note } from "../Notes";
import { PettyPanel } from "../shift-kas/PettyPanel";
import { PettySection } from "../shift-kas/PettySection";
import { branchLabel } from "../shift-kas/shift-text";
import { ShiftHeader } from "../shift-kas/ShiftHeader";
import { ShiftList } from "../shift-kas/ShiftList";
import { ShiftPanel } from "../shift-kas/ShiftPanel";
import { ShiftEmpty, ShiftErrorNote } from "../shift-kas/ShiftStates";
import { ShiftTable, useShiftColumns } from "../shift-kas/ShiftTable";
import { ShiftToolbar } from "../shift-kas/ShiftToolbar";

interface DemoData {
  sessions: CashSessionResponse[];
  petty: PettyCashResponse[];
  branches: ShiftBranch[];
}

/** The right side holds one thing at a time: a shift, or the petty cash form. */
type Panel = { kind: "shift"; id: string } | { kind: "petty" } | null;

/**
 * The page fetches; the components only receive data. Sample shifts appear
 * only when `isDemoDataEnabled()`, without buttons that would save something.
 */
export function CashManagementPage() {
  const { user, role } = useAuth();
  const manages = hasRole(ROLE_SETS.adminOwner, role);
  const userId = user?.id ?? null;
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
    void import("@/app/demo/cash-management").then(({ DEMO_CASH_SESSIONS, DEMO_PETTY_CASH, DEMO_CASH_BRANCHES }) => {
      if (!cancelled) {
        setDemoData({ sessions: DEMO_CASH_SESSIONS, petty: DEMO_PETTY_CASH, branches: DEMO_CASH_BRANCHES });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const live = useShiftKasData({ userId, day, today, enabled: !demo && Boolean(user), allBranches: manages });
  const actions = useShiftActions(userId);
  const sessions = demo ? (demoData?.sessions ?? null) : live.sessions;
  const petty = demo ? (demoData?.petty ?? null) : live.petty;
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

  const [filter, updateFilter] = useScopedFilter(DEFAULT_SHIFT_FILTER);
  const allRows = useMemo(
    () => (sessions ? buildShiftRows({ sessions, day, today }) : []),
    [sessions, day, today],
  );
  const rows = useMemo(() => rowsOfBranch(allRows, filter.storeNbr), [allRows, filter.storeNbr]);
  const counts = useMemo(() => tabCounts(rows), [rows]);

  const [panel, setPanel] = useState<Panel>(null);
  const [closing, setClosing] = useState<CashSessionResponse | null>(null);
  const selectedId = panel?.kind === "shift" ? panel.id : null;
  const selectShift = (id: string) => setPanel({ kind: "shift", id });
  const closePanel = () => setPanel(null);

  const clearFilters = () => updateFilter({ query: "", ...(rows.length === 0 ? { storeNbr: null } : {}) });
  const showDay = (next: string) => {
    setPickedDay(next === today ? null : next);
    closePanel();
  };

  const deferredQuery = useDeferredValue(filter.query);
  const activeFilter = useMemo(() => ({ ...filter, query: deferredQuery }), [filter, deferredQuery]);
  const shown = useMemo(() => filterShifts(rows, activeFilter), [rows, activeFilter]);
  const options = useMemo(() => branchChoices(branches ?? [], allRows, filter.storeNbr), [branches, allRows, filter.storeNbr]);
  const emptyKind = shiftEmptyKind(rows, activeFilter, shown.length);
  const selectedRow = rows.find((row) => row.id === selectedId) ?? null;
  const openRows = useMemo(() => rows.filter((row) => row.open), [rows]);
  const canRecord = !demo && day === today && openRows.length > 0;
  const pettyRows = useMemo(() => (petty ? buildPettyRows(petty, filter.storeNbr) : null), [petty, filter.storeNbr]);
  const livePetty = useShiftPetty(userId, demo ? null : (selectedRow?.id ?? null));
  // Oldest first, as steps between "Shift dibuka" and "Shift ditutup".
  const shiftPetty = useMemo(() => {
    const items = demo ? (petty?.filter((item) => item.cash_session_id === selectedRow?.id) ?? null) : livePetty;
    return items ? buildPettyRows(items, null).reverse() : null;
  }, [demo, petty, livePetty, selectedRow?.id]);
  const ownShift = sessions?.find((session) => session.status === "open" && session.cashier_id === userId)?.id ?? null;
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

  const checkSelected = async () => {
    if (!selectedRow) return null;
    const answer = await actions.check(selectedRow.id);
    return answer.ok ? null : answer.failure;
  };
  const startClosing = () => {
    // On phones the detail is a dialog too: only one of them at a time.
    setClosing(sessions?.find((session) => session.id === selectedId) ?? null);
    if (!docked) closePanel();
  };

  const recording = panel?.kind === "petty" && canRecord;
  const compact = docked && (selectedRow != null || recording);
  const sorted = useSortedRows(shown, useShiftColumns(day, compact));
  const side = recording ? (
    <PettyPanel
      shifts={openRows}
      initialShift={ownShift ?? (openRows.length === 1 ? openRows[0].id : null)}
      record={actions.recordPetty}
      onClose={closePanel}
      docked={docked}
    />
  ) : (
    <ShiftPanel
      row={selectedRow}
      petty={shiftPetty}
      day={day}
      onClose={closePanel}
      onCheck={!demo && manages && selectedRow && !selectedRow.open && !selectedRow.check ? checkSelected : null}
      onCloseShift={!demo && selectedRow?.open ? startClosing : null}
      salesHref={!demo && selectedRow ? `/riwayat-transaksi?shift=${selectedRow.id}` : null}
      docked={docked}
    />
  );

  return (
    <div className={SHIFT_KAS.page}>
      <div className={cn(SHIFT_KAS.layout, docked && (selectedRow || recording) && SHIFT_KAS.layoutWithPanel)}>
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
          {!demo && screen === "data" && live.truncated ? <Note>{t("shiftkas.truncated")}</Note> : null}

          <Tabs
            value={filter.tab}
            onValueChange={(tab) => updateFilter({ tab: tab as ShiftTab })}
            className={SHIFT_KAS.main}
          >
            <ShiftToolbar
              filter={filter}
              counts={screen === "data" ? counts : null}
              branches={options}
              day={day}
              today={today}
              searchable={manages}
              narrowed={narrowed}
              onQuery={(query) => updateFilter({ query })}
              onBranch={(storeNbr) => updateFilter({ storeNbr })}
              onDay={showDay}
            />

            <TabsContent value={filter.tab} tabIndex={-1} hidden={screen === "error"}>
              <ListCard
                label={t("shiftkas.table.label")}
                loading={screen === "data" ? null : t("shiftkas.loading")}
                stale={isRetrying}
                empty={
                  <ShiftEmpty
                    kind={emptyKind ?? "day"}
                    tab={filter.tab}
                    isToday={day === today}
                    filterSummary={filterSummary || null}
                    onClearFilters={clearFilters}
                    onShowAll={() => updateFilter({ tab: "all" })}
                    onOtherDay={() => showDay(day === today ? dayBefore(today) : today)}
                  />
                }
                slice={{ total: shown.length }}
              >
                <RevealItem className="hidden md:block">
                  <ShiftTable
                    headers={sorted.headers}
                    rows={sorted.rows}
                    day={day}
                    selectedId={selectedId}
                    onSelect={selectShift}
                    compact={compact}
                  />
                </RevealItem>
                <div className="md:hidden">
                  <ShiftList rows={shown} day={day} selectedId={selectedId} onSelect={selectShift} />
                </div>
              </ListCard>
            </TabsContent>
          </Tabs>

          {screen === "data" && (pettyRows || !showErrorNote) ? (
            <PettySection
              titleId="shift-kas-petty"
              day={day}
              isToday={day === today}
              rows={pettyRows}
              onRecord={canRecord ? () => setPanel({ kind: "petty" }) : null}
            />
          ) : null}
        </div>

        {side}
      </div>

      {closing ? (
        <CloseShiftDialog
          shift={closing}
          actions={actions}
          onDismiss={() => setClosing(null)}
          onClosed={() => {
            selectShift(closing.id);
            setClosing(null);
          }}
        />
      ) : null}
      <span className="sr-only" aria-live="polite">
        {hasRows && !emptyKind
          ? t("shiftkas.filter.count", { shown: formatNumber(shown.length), total: formatNumber(rows.length) })
          : ""}
      </span>
    </div>
  );
}

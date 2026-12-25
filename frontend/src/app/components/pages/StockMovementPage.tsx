"use client";

/**
 * Pergerakan stok (SPEC 4.6, Tahap 2), on real data only: one WIB day of
 * `GET /inventory/stock/movements`, recorded by staff or written by cashier
 * sales, and the "Catat pergerakan" panel for Masuk, Transfer, Pemakaian, and
 * Rusak. Opname has its own page with a count sheet (`OpnamePage`).
 */
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RevealItem } from "@/app/components/motion/Reveal";
import { Tabs, TabsContent } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { usePageOfBranch, useScopedFilter } from "@/app/hooks/useBranchScope";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useDebounce } from "@/app/hooks/useDebounce";
import { useInventarisMatrix } from "@/app/hooks/useInventarisMatrix";
import { usePergerakanData, useRecordMovement } from "@/app/hooks/usePergerakanData";
import { useTodayWib } from "@/app/hooks/useShiftKasData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { formatNumber } from "@/app/lib/format";
import { shouldFetchMatrix, type InventarisAccess } from "@/app/lib/inventaris-view";
import type {
  StockMatrixBranch,
  StockMovementItem,
  StockMovementList,
  StockMovementQuery,
} from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import {
  buildMovementRows,
  DEFAULT_GERAK_FILTER,
  emptyMovementForm,
  gerakEmptyKind,
  movementCounts,
  movementFacts,
  movementPage,
  movementQuery,
  pickProduct,
  visibleTabs,
  type GerakFilter,
  type GerakTab,
  type MovementForm,
} from "@/app/lib/pergerakan-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { dayBefore, shiftScreen } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { ListCard } from "../ListCard";
import { GerakHeader } from "../pergerakan/GerakHeader";
import { GerakList } from "../pergerakan/GerakList";
import { GerakEmpty } from "../pergerakan/GerakStates";
import { GerakTable } from "../pergerakan/GerakTable";
import { GerakToolbar } from "../pergerakan/GerakToolbar";
import { RecordPanel } from "../pergerakan/RecordPanel";
import { Note } from "../Notes";
import { ShiftErrorNote } from "../shift-kas/ShiftStates";

interface DemoData {
  list: (query: StockMovementQuery) => StockMovementList;
  branches: StockMatrixBranch[];
}

/** What the link already knows; the form still asks for the rest. */
type TransferLink = Pick<MovementForm, "storeNbr" | "toStore" | "quantity">;

/**
 * "Transfer" on an item in Inventaris comes here as `?transfer=<id>`, and Saran
 * restok adds `&dari=&ke=&jumlah=`. The form opens once the products are here,
 * and the address goes back to the plain page.
 */
function OpenTransfer({ ready, onOpen }: { ready: boolean; onOpen: (productId: string, link: TransferLink) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const productId = params.get("transfer");
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });
  useEffect(() => {
    if (!productId || !ready) return;
    onOpenRef.current(productId, {
      storeNbr: Number(params.get("dari")) || null,
      toStore: Number(params.get("ke")) || null,
      quantity: params.get("jumlah") ?? "",
    });
    router.replace(pathname, { scroll: false });
  }, [params, productId, ready, router, pathname]);
  return null;
}

/** The page fetches; the components only receive data. Sample records appear only when `isDemoDataEnabled()`. */
export function StockMovementPage() {
  const { user, role } = useAuth();
  const { t, lang } = useTranslation();
  const demo = isDemoDataEnabled();
  const docked = useBreakpoint("xl");
  const today = useTodayWib();

  const [demoData, setDemoData] = useState<DemoData | null>(null);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/stock-movements").then(({ demoMovementList, DEMO_MOVEMENT_BRANCHES }) => {
      if (!cancelled) setDemoData({ list: demoMovementList, branches: DEMO_MOVEMENT_BRANCHES });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // null follows today, also past midnight.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day = pickedDay ?? today;
  const [filter, patchFilter] = useScopedFilter(DEFAULT_GERAK_FILTER);
  const [page, setPage] = usePageOfBranch(filter.storeNbr);
  const [recording, setRecording] = useState(false);
  // Every opening starts with a fresh form; an item from Inventaris is filled in.
  const [formNumber, setFormNumber] = useState(0);
  const [prefilled, setPrefilled] = useState<MovementForm | null>(null);
  const recordButtonRef = useRef<HTMLButtonElement>(null);
  const record = useRecordMovement();

  const updateFilter = (patch: Partial<GerakFilter>) => {
    patchFilter(patch);
    setPage(1);
  };
  const showDay = (next: string) => {
    setPickedDay(next === today ? null : next);
    setPage(1);
  };

  const storeNbr = user?.storeNbr ?? null;
  const access = useMemo<InventarisAccess>(
    () => ({ storeScoped: !hasRole(ROLE_SETS.adminOwner, role), storeNbr }),
    [role, storeNbr],
  );
  const hasBranch = demo || !user || shouldFetchMatrix(access);
  const stock = useInventarisMatrix(!demo && Boolean(user), access);

  // The server searches, so wait until typing pauses.
  const debouncedQuery = useDebounce(filter.query);
  const activeFilter = useMemo(() => ({ ...filter, query: debouncedQuery }), [filter, debouncedQuery]);
  const query = useMemo(() => movementQuery({ day, filter: activeFilter, page }), [day, activeFilter, page]);
  const live = usePergerakanData({
    query,
    selfId: user?.id ?? null,
    isToday: day === today,
    enabled: !demo && Boolean(user) && hasBranch,
  });
  const list = demo ? (demoData?.list(query) ?? null) : live.list;
  const isStale = !demo && (live.isStale || live.isRetrying);
  const showErrorNote = !demo && live.isError;
  const screen = shiftScreen({
    hasData: list != null,
    isLoading: demo ? demoData == null : !user || live.isLoading,
    isError: showErrorNote,
  });

  const rows = useMemo(() => (list ? buildMovementRows(list.items) : []), [list]);
  const counts = list ? movementCounts(list.summary) : null;
  const facts = list ? movementFacts(list.summary) : null;
  const slice = movementPage(list?.total ?? 0, page, rows.length);
  // The last page can disappear while it is open (search, or a refresh).
  if (list && !isStale && page > slice.page) setPage(slice.page);

  const branches = (demo ? demoData?.branches : stock.matrix?.branches) ?? [];
  const filterSummary = [
    activeFilter.query.trim() ? `“${activeFilter.query.trim()}”` : null,
    branches.find((branch) => branch.store_nbr === filter.storeNbr)?.name ?? null,
  ]
    .filter((part): part is string => part != null)
    .join(" · ");
  const emptyKind = counts && list ? gerakEmptyKind(activeFilter, counts, list.total) : null;
  const hasTabs = visibleTabs(filter.source).length > 0;
  const lastUpdated =
    list && live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;

  /** Show the new record: today, recorded by staff, without filters that would hide it. */
  const handleSaved = (item: StockMovementItem) => {
    setPickedDay(null);
    patchFilter({
      ...DEFAULT_GERAK_FILTER,
      storeNbr: filter.storeNbr === item.store_nbr ? filter.storeNbr : null,
    });
    setPage(1);
  };
  const initialStore = access.storeScoped ? storeNbr : filter.storeNbr;
  const canRecord = !demo && Boolean(user) && hasBranch;
  const openTransfer = (productId: string, link: TransferLink) => {
    const form: MovementForm = { ...emptyMovementForm(link.storeNbr ?? initialStore), kind: "transfer" };
    setPrefilled(
      stock.matrix
        ? { ...pickProduct(form, stock.matrix, productId), toStore: link.toStore, quantity: link.quantity }
        : form,
    );
    setFormNumber((current) => current + 1);
    setRecording(true);
  };
  const closeForm = () => {
    setRecording(false);
    recordButtonRef.current?.focus();
  };

  return (
    <div className={GERAK.page}>
      <div className={cn(GERAK.layout, docked && recording && GERAK.layoutWithPanel)}>
        <div className={GERAK.main}>
          <GerakHeader
            day={day}
            source={filter.source}
            facts={facts}
            filterSummary={filterSummary || null}
            showDemoChip={demo}
            refreshing={live.isRetrying}
            canRecord={canRecord}
            recording={recording}
            onRecord={() => {
              // Fresh stock numbers for the form.
              stock.retry();
              if (!recording) {
                setPrefilled(null);
                setFormNumber((current) => current + 1);
              }
              setRecording(true);
            }}
            recordButtonRef={recordButtonRef}
          />

          {showErrorNote ? (
            <ShiftErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={live.isRetrying} />
          ) : null}
          {facts && facts.withoutCost > 0 && filter.source === "staff" ? (
            <Note>{t("gerak.without_cost", { count: formatNumber(facts.withoutCost) })}</Note>
          ) : null}

          <Tabs value={filter.tab} onValueChange={(tab) => updateFilter({ tab: tab as GerakTab })} className={GERAK.main}>
            {hasBranch ? (
              <GerakToolbar
                filter={filter}
                counts={counts}
                branches={branches}
                day={day}
                today={today}
                onChange={updateFilter}
                onDay={showDay}
              />
            ) : null}

            <TabsContent
              value={filter.tab}
              tabIndex={-1}
              hidden={screen === "error" && hasBranch}
              // Cashier sales have no tabs, so the list names itself.
              {...(hasTabs ? {} : { role: "region", "aria-labelledby": undefined, "aria-label": t("gerak.table.label") })}
            >
              <ListCard
                label={t("gerak.page.label")}
                loading={screen === "data" || !hasBranch ? null : t("gerak.loading")}
                stale={isStale}
                empty={
                  <GerakEmpty
                    kind={hasBranch ? (emptyKind ?? "day") : "no_branch"}
                    tab={filter.tab}
                    source={filter.source}
                    isToday={day === today}
                    filterSummary={filterSummary || null}
                    onClearFilters={() => updateFilter({ query: "", storeNbr: null })}
                    onShowAll={() => updateFilter({ tab: "all" })}
                    onOtherDay={() => showDay(day === today ? dayBefore(today) : today)}
                  />
                }
                slice={slice}
                onPage={setPage}
              >
                <RevealItem className="hidden md:block">
                  <GerakTable rows={rows} compact={!docked || recording} />
                </RevealItem>
                <div className="md:hidden">
                  <GerakList rows={rows} />
                </div>
              </ListCard>
            </TabsContent>
          </Tabs>
        </div>

        {/* One place for both layouts, so turning a tablet keeps what was typed. */}
        <RecordPanel
          key={formNumber}
          open={recording}
          docked={docked}
          stock={stock}
          recorder={user?.name ?? ""}
          today={today}
          initialForm={prefilled ?? emptyMovementForm(initialStore)}
          record={record}
          onSaved={handleSaved}
          onClose={closeForm}
        />
      </div>

      <Suspense fallback={null}>
        <OpenTransfer ready={canRecord && (stock.matrix != null || stock.isError)} onOpen={openTransfer} />
      </Suspense>
      <span className="sr-only" aria-live="polite">
        {list && !isStale && list.total > 0 ? t("gerak.live.count", { count: formatNumber(list.total) }) : ""}
      </span>
    </div>
  );
}

"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/context/AuthContext";
import { INVENTORY_UNITS, ROLE_SETS, hasRole } from "@/app/domain/constants";
import { useInventarisMatrix } from "@/app/hooks/useInventarisMatrix";
import { useRecentMovements, type RecentMovementsState } from "@/app/hooks/usePergerakanData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import type { StockSummaryResponse } from "@/app/lib/dashboard-client";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import {
  buildInventarisView,
  DEFAULT_INVENTARIS_FILTER,
  filterRows,
  inventarisEmptyKind,
  inventarisScreen,
  paginate,
  type InventarisAccess,
  type InventarisFilter,
} from "@/app/lib/inventaris-view";
import type { StockMatrixResponse, StockMovementList, StockMovementQuery } from "@/app/lib/inventory-client";
import { GERAK_RULES } from "@/app/lib/pergerakan-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { InventarisHeader } from "../inventaris/InventarisHeader";
import { InventarisPager } from "../inventaris/InventarisPager";
import { InventarisEmpty, InventarisErrorNote, InventarisSkeleton } from "../inventaris/InventarisStates";
import { InventarisToolbar } from "../inventaris/InventarisToolbar";
import { ProductPanel } from "../inventaris/ProductDetail";
import { StockMatrixTable } from "../inventaris/StockMatrixTable";
import { StockProductList } from "../inventaris/StockProductList";

interface DemoMovements {
  list: (query: StockMovementQuery) => StockMovementList;
}

/** A product without a unit shows the backend column default (`products.unit`, "pcs"). */
const FALLBACK_UNIT = INVENTORY_UNITS[0];
const RESULTS_ID = "inventaris-results";

/**
 * Inventaris (R8, SPEC 7 Tahap 1R). The page fetches; the components only
 * receive data. Real data only: `GET /inventory/stock/matrix`. Sample data
 * appears only when `isDemoDataEnabled()`. Buttons for work that is not built
 * yet (Impor Excel, Barang baru, ekspor, Opname, Transfer, Layanan, Saran
 * restok) are not shown (SPEC 4.10).
 */
export function InventarisPage() {
  const { user, role } = useAuth();
  const { t, lang } = useTranslation();
  const queryClient = useQueryClient();
  const demo = isDemoDataEnabled();
  const docked = useBreakpoint("xl");

  const [demoMatrix, setDemoMatrix] = useState<StockMatrixResponse | null>(null);
  const [demoMovements, setDemoMovements] = useState<DemoMovements | null>(null);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/inventaris").then(({ DEMO_INVENTARIS }) => {
      if (!cancelled) setDemoMatrix(DEMO_INVENTARIS);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/stock-movements").then(({ demoMovementList }) => {
      if (!cancelled) setDemoMovements({ list: demoMovementList });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const storeNbr = user?.storeNbr ?? null;
  const access = useMemo<InventarisAccess>(
    () => ({ storeScoped: !hasRole(ROLE_SETS.adminOwner, role), storeNbr }),
    [role, storeNbr],
  );
  const live = useInventarisMatrix(!demo && Boolean(user), access);
  const matrix = demo ? demoMatrix : live.matrix;
  const isRetrying = !demo && live.isRetrying;
  const screen =
    !demo && !user
      ? "loading"
      : inventarisScreen({
          access,
          hasData: matrix != null,
          isLoading: demo ? demoMatrix == null : live.isLoading,
          isError: !demo && live.isError,
          errorStatus: demo ? null : live.errorStatus,
        });
  const showErrorNote = !demo && live.isError && screen !== "no_branches";
  const view = useMemo(
    () => (matrix ? buildInventarisView(matrix, access, { fallbackUnit: FALLBACK_UNIT }) : null),
    [matrix, access],
  );

  // The sidebar badge reads the stock summary. When it disagrees with the
  // matrix that just arrived (stock changed in between), refresh it so the
  // menu and this page show the same number.
  const alertCount = view?.counts.alert ?? null;
  useEffect(() => {
    if (demo || alertCount == null) return;
    const key = ["inventory", "stock-summary", storeNbr ?? "all"];
    const cached = queryClient.getQueryData<StockSummaryResponse>(key);
    if (cached && cached.critical + cached.out_of_stock !== alertCount) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }, [alertCount, demo, queryClient, storeNbr]);

  const [filter, setFilter] = useState<InventarisFilter>(DEFAULT_INVENTARIS_FILTER);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement>(null);

  const updateFilter = (patch: Partial<InventarisFilter>) => {
    setFilter((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const goToPage = (next: number) => {
    setPage(next);
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  // Typing stays responsive with thousands of rows: the list follows a step behind.
  const deferredQuery = useDeferredValue(filter.query);
  const activeFilter = useMemo(() => ({ ...filter, query: deferredQuery }), [filter, deferredQuery]);
  const filtered = useMemo(() => (view ? filterRows(view.rows, activeFilter) : []), [view, activeFilter]);
  const slice = paginate(filtered, page);
  const emptyKind = view ? inventarisEmptyKind(view, activeFilter, filtered.length) : null;
  const selectedRow = view?.rows.find((row) => row.id === selectedId) ?? null;
  const liveRecent = useRecentMovements(selectedRow?.id ?? null, access.storeScoped ? storeNbr : null, !demo);
  const recent: RecentMovementsState =
    demo && selectedRow
      ? {
          items:
            demoMovements?.list({ product_id: selectedRow.id, limit: GERAK_RULES.recentLimit }).items ??
            null,
          isError: false,
        }
      : liveRecent;

  const filterSummary = [filter.query.trim() ? `“${filter.query.trim()}”` : null, filter.category]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const lastUpdated =
    view && live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;

  return (
    <div className={INVENTARIS.page}>
      <div className={cn(INVENTARIS.layout, docked && selectedRow && INVENTARIS.layoutWithPanel)}>
        <div className={INVENTARIS.main}>
          <InventarisHeader
            counts={screen === "data" ? (view?.counts ?? null) : null}
            stockValue={screen === "data" ? (view?.stockValue ?? null) : null}
            factsPending={screen === "loading"}
            showDemoChip={demo}
            refreshing={isRetrying}
          />

          {showErrorNote ? (
            <InventarisErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={isRetrying} />
          ) : null}

          {screen === "no_branches" ? (
            <section className={INVENTARIS.card}>
              <InventarisEmpty
                kind="no_branches"
                filterSummary={null}
                onClearFilters={() => updateFilter({ query: "", category: null })}
                onShowAll={() => updateFilter({ tab: "all" })}
              />
            </section>
          ) : screen === "data" && view ? (
            <div aria-busy={isRetrying} className={cn(INVENTARIS.main, isRetrying && INVENTARIS.stale)}>
              {emptyKind === "store" || emptyKind === "no_branches" ? (
                <section className={INVENTARIS.card}>
                  <InventarisEmpty
                    kind={emptyKind}
                    filterSummary={null}
                    onClearFilters={() => updateFilter({ query: "", category: null })}
                    onShowAll={() => updateFilter({ tab: "all" })}
                  />
                </section>
              ) : (
                <>
                  <InventarisToolbar
                    panelId={RESULTS_ID}
                    filter={filter}
                    counts={view.counts}
                    categories={view.categories}
                    onTab={(tab) => updateFilter({ tab })}
                    onQuery={(query) => updateFilter({ query })}
                    onCategory={(category) => updateFilter({ category })}
                    onSort={(sort) => updateFilter({ sort })}
                  />
                  <section
                    ref={resultsRef}
                    id={RESULTS_ID}
                    role="tabpanel"
                    aria-labelledby={`${RESULTS_ID}-tab-${filter.tab}`}
                    className={cn(INVENTARIS.card, "scroll-mt-2")}
                  >
                    {emptyKind ? (
                      <InventarisEmpty
                        kind={emptyKind}
                        filterSummary={filterSummary || null}
                        onClearFilters={() => updateFilter({ query: "", category: null })}
                        onShowAll={() => updateFilter({ tab: "all" })}
                      />
                    ) : (
                      <>
                        <div className="hidden md:block">
                          <StockMatrixTable
                            branches={view.branches}
                            rows={slice.items}
                            selectedId={selectedId}
                            onSelect={setSelectedId}
                          />
                        </div>
                        <div className="md:hidden">
                          <StockProductList rows={slice.items} selectedId={selectedId} onSelect={setSelectedId} />
                        </div>
                        <InventarisPager
                          from={slice.from}
                          to={slice.to}
                          total={slice.total}
                          page={slice.page}
                          pageCount={slice.pageCount}
                          onPage={goToPage}
                        />
                      </>
                    )}
                  </section>
                </>
              )}
            </div>
          ) : screen === "loading" ? (
            <InventarisSkeleton />
          ) : null}
        </div>

        {docked ? <ProductPanel row={selectedRow} recent={recent} onClose={() => setSelectedId(null)} docked /> : null}
      </div>

      {!docked ? <ProductPanel row={selectedRow} recent={recent} onClose={() => setSelectedId(null)} docked={false} /> : null}
      <span className="sr-only" aria-live="polite">
        {screen === "data" && view && !emptyKind
          ? t("inventaris.page.range", { from: slice.from, to: slice.to, total: slice.total })
          : ""}
      </span>
    </div>
  );
}

"use client";

import { Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { RevealItem } from "@/app/components/motion/Reveal";
import { Card } from "@/app/components/ui/card";
import { useSortedRows } from "@/app/components/ui/data-table";
import { Tabs, TabsContent } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { INVENTORY_UNITS, ROLE_SETS, hasRole } from "@/app/domain/constants";
import { useBarangSave } from "@/app/hooks/useBarangSave";
import { useInventarisMatrix } from "@/app/hooks/useInventarisMatrix";
import { useRecentMovements, type RecentMovementsState } from "@/app/hooks/usePergerakanData";
import { useRestock } from "@/app/hooks/useRestock";
import { useTranslation } from "@/app/i18n";
import { openBranches } from "@/app/lib/barang-view";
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
  type InventarisTab,
  type ProductRow,
} from "@/app/lib/inventaris-view";
import {
  downloadProductList,
  type StockMatrixBranch,
  type StockMatrixResponse,
  type StockMovementList,
  type StockMovementQuery,
} from "@/app/lib/inventory-client";
import { GERAK_RULES } from "@/app/lib/pergerakan-view";
import { saveBlobAsFile } from "@/app/lib/reporting-client";
import { useBreakpoint } from "@/app/lib/responsive";
import { todayWib } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { BarangDiscardDialog } from "../inventaris/BarangDiscardDialog";
import { BarangPanel } from "../inventaris/BarangPanel";
import { InventarisHeader } from "../inventaris/InventarisHeader";
import { InventarisEmpty, InventarisSkeleton } from "../inventaris/InventarisStates";
import { InventarisToolbar } from "../inventaris/InventarisToolbar";
import { ProductPanel } from "../inventaris/ProductDetail";
import { StockMatrixTable, useStockColumns } from "../inventaris/StockMatrixTable";
import { StockProductList } from "../inventaris/StockProductList";
import { LIST_CARD, ListCard } from "../ListCard";
import { ErrorNote } from "../Notes";

interface DemoMovements {
  list: (query: StockMovementQuery) => StockMovementList;
}

/** A product without a unit shows the backend column default (`products.unit`, "pcs"). */
const FALLBACK_UNIT = INVENTORY_UNITS[0];
const NO_BRANCHES: StockMatrixBranch[] = [];

/**
 * Ctrl K "Tambah produk baru" comes here as `?barang=baru`. The panel opens and
 * the address goes back to the plain page, so a reload does not open it again.
 */
function OpenFromAddress({ onOpen }: { onOpen: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const wanted = useSearchParams().get("barang") === "baru";
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });
  useEffect(() => {
    if (!wanted) return;
    onOpenRef.current();
    router.replace(pathname, { scroll: false });
  }, [wanted, router, pathname]);
  return null;
}

/**
 * Inventaris (R8, SPEC 7 Tahap 1R). The page fetches; the components only
 * receive data. Real data only: `GET /inventory/stock/matrix`. Sample data
 * appears only when `isDemoDataEnabled()`. Buttons for work that is not built
 * yet (Layanan, Saran restok) are not
 * shown (SPEC 4.10).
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
  const { picked, storeNbr: scopeStore } = useBranchScope();
  const access = useMemo<InventarisAccess>(
    () => ({ storeScoped: !hasRole(ROLE_SETS.adminOwner, role), storeNbr, picked }),
    [role, storeNbr, picked],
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
  // The form edits an item in every branch of the account, whatever branch the sidebar shows.
  const formView = useMemo(
    () => (matrix ? buildInventarisView(matrix, { ...access, picked: null }, { fallbackUnit: FALLBACK_UNIT }) : null),
    [matrix, access],
  );

  // The sidebar badge reads the stock summary. When it disagrees with the
  // matrix that just arrived (stock changed in between), refresh it so the
  // menu and this page show the same number.
  const alertCount = view?.counts.alert ?? null;
  useEffect(() => {
    if (demo || alertCount == null) return;
    const key = ["inventory", "stock-summary", scopeStore ?? "all"];
    const cached = queryClient.getQueryData<StockSummaryResponse>(key);
    if (cached && cached.critical + cached.out_of_stock !== alertCount) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }, [alertCount, demo, queryClient, scopeStore]);

  const [filter, setFilter] = useState<InventarisFilter>(DEFAULT_INVENTARIS_FILTER);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Barang baru and Ubah barang share the right panel with the detail. The
  // number makes every opening start with a fresh form.
  const [editor, setEditor] = useState<{ open: boolean; number: number; row: ProductRow | null }>({
    open: false,
    number: 0,
    row: null,
  });
  const [saved, setSaved] = useState<{ productId: string; mode: "new" | "edit" } | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const saveBarang = useBarangSave();
  const canEdit = !demo && Boolean(user) && screen !== "no_branches";
  const editing = canEdit && editor.open;
  const [draftChanged, setDraftChanged] = useState(false);
  /** What was pressed while the form still held something typed; it waits for the answer. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const leaveForm = (go: () => void) => {
    if (editing && draftChanged) setLeaving(() => go);
    else go();
  };

  const [exportState, setExportState] = useState<"idle" | "busy" | "failed">("idle");
  /** Every active item of the branch in the sidebar, whatever the search shows. */
  const handleExport = async () => {
    setExportState("busy");
    try {
      saveBlobAsFile(await downloadProductList(picked ?? undefined), `barang-${todayWib(Date.now())}.xlsx`);
      setExportState("idle");
    } catch {
      setExportState("failed");
    }
  };

  const openEditor = (row: ProductRow | null) => {
    if (editor.open && !row && !editor.row) return;
    leaveForm(() => {
      setSaved(null);
      if (!row) setSelectedId(null);
      setEditor((current) => ({ open: true, number: current.number + 1, row }));
    });
  };
  const closeEditor = () => {
    leaveForm(() => {
      setEditor((current) => ({ ...current, open: false }));
      if (!editor.row) addButtonRef.current?.focus();
    });
  };
  const selectProduct = (id: string | null) => {
    leaveForm(() => {
      setSaved(null);
      setSelectedId(id);
      setEditor((current) => (current.open ? { ...current, open: false } : current));
    });
  };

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
  const sorted = useSortedRows(filtered, useStockColumns(view?.branches ?? NO_BRANCHES));
  const slice = paginate(sorted.rows, page);
  const emptyKind = view ? inventarisEmptyKind(view, activeFilter, filtered.length) : null;
  const selectedRow = view?.rows.find((row) => row.id === selectedId) ?? null;
  const { advice } = useRestock(scopeStore, !demo && Boolean(user));
  const liveRecent = useRecentMovements(selectedRow?.id ?? null, access.storeScoped ? storeNbr : picked, !demo);
  const recent: RecentMovementsState =
    demo && selectedRow
      ? {
          items:
            demoMovements?.list({ product_id: selectedRow.id, limit: GERAK_RULES.recentLimit }).items ??
            null,
          isError: false,
        }
      : liveRecent;

  const suppliers = useMemo(
    () => [...new Set((view?.rows ?? []).flatMap((row) => (row.supplier ? [row.supplier] : [])))].sort(),
    [view],
  );
  const editedRow = editor.row ? (formView?.rows.find((row) => row.id === editor.row?.id) ?? editor.row) : null;
  const startBranches = editedRow
    ? openBranches(editedRow)
    : (formView?.branches.map((branch) => ({ storeNbr: branch.store_nbr, name: branch.name })) ?? null);
  const savedNote = saved && saved.productId === selectedId ? t(`inventaris.saved.${saved.mode}`) : null;
  const detail = {
    row: editing ? null : selectedRow,
    recent,
    restock: advice?.items.filter((item) => item.product_id === selectedRow?.id) ?? [],
    savedNote,
    onEdit: canEdit ? () => openEditor(selectedRow) : undefined,
    onClose: () => selectProduct(null),
  };

  const filterSummary = [filter.query.trim() ? `“${filter.query.trim()}”` : null, filter.category]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const emptyActions = {
    filterSummary: filterSummary || null,
    onClearFilters: () => updateFilter({ query: "", category: null }),
    onShowAll: () => updateFilter({ tab: "all" }),
    onAdd: canEdit ? () => openEditor(null) : undefined,
  };
  const lastUpdated =
    view && live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;

  return (
    <div className={INVENTARIS.page}>
      <div className={cn(INVENTARIS.layout, docked && (editing || selectedRow) && INVENTARIS.layoutWithPanel)}>
        <div className={INVENTARIS.main}>
          <InventarisHeader
            counts={screen === "data" ? (view?.counts ?? null) : null}
            stockValue={screen === "data" ? (view?.stockValue ?? null) : null}
            factsPending={screen === "loading"}
            showDemoChip={demo}
            refreshing={isRetrying}
            canAdd={canEdit}
            adding={editing && !editor.row}
            onAdd={() => openEditor(null)}
            addButtonRef={addButtonRef}
            exporting={exportState === "busy"}
            onExport={() => void handleExport()}
          />

          {exportState === "failed" ? (
            <ErrorNote>{t("inventaris.export_error")}</ErrorNote>
          ) : null}

          {showErrorNote ? (
            <ErrorNote onRetry={live.retry} retrying={isRetrying}>
              <span className="font-medium">{t("inventaris.error.title")}</span>
              {lastUpdated ? <> {t("inventaris.error.since", { time: lastUpdated })}</> : null}
            </ErrorNote>
          ) : null}

          {screen === "no_branches" || emptyKind === "store" || emptyKind === "no_branches" ? (
            <Card className={LIST_CARD}>
              <InventarisEmpty kind={emptyKind === "store" ? "store" : "no_branches"} {...emptyActions} />
            </Card>
          ) : screen === "data" && view ? (
            <Tabs
              value={filter.tab}
              onValueChange={(tab) => updateFilter({ tab: tab as InventarisTab })}
              className={INVENTARIS.main}
            >
              <InventarisToolbar
                filter={filter}
                counts={view.counts}
                categories={view.categories}
                onQuery={(query) => updateFilter({ query })}
                onCategory={(category) => updateFilter({ category })}
                sortedColumn={sorted.headers.find((header) => header.sorted)?.column.title ?? null}
                onSort={(sort) => {
                  // The order of this list wins from the order of a column.
                  sorted.reset();
                  updateFilter({ sort });
                }}
              />
              <TabsContent ref={resultsRef} value={filter.tab} tabIndex={-1} className="scroll-mt-2">
                <ListCard
                  label={t("inventaris.page.label")}
                  loading={null}
                  stale={isRetrying}
                  empty={<InventarisEmpty kind={emptyKind ?? "filter"} {...emptyActions} />}
                  slice={slice}
                  onPage={goToPage}
                >
                  <RevealItem className="hidden md:block">
                    <StockMatrixTable
                      headers={sorted.headers}
                      rows={slice.items}
                      selectedId={selectedId}
                      onSelect={selectProduct}
                      onSort={() => setPage(1)}
                    />
                  </RevealItem>
                  <div className="md:hidden">
                    <StockProductList rows={slice.items} selectedId={selectedId} onSelect={selectProduct} />
                  </div>
                </ListCard>
              </TabsContent>
            </Tabs>
          ) : screen === "loading" ? (
            <InventarisSkeleton />
          ) : null}
        </div>

        <ProductPanel {...detail} docked={docked} />
        {/* One place for both layouts, so turning a tablet keeps what was typed. */}
        <BarangPanel
          key={editor.number}
          open={editing}
          docked={docked}
          row={editor.row}
          branches={startBranches}
          loadError={live.isError}
          onRetry={live.retry}
          categories={view?.categories ?? []}
          suppliers={suppliers}
          save={saveBarang}
          onChanged={setDraftChanged}
          onSaved={(productId, mode) => {
            setLeaving(null);
            setSelectedId(productId);
            setSaved({ productId, mode });
            setEditor((current) => ({ ...current, open: false }));
          }}
          onClose={closeEditor}
        />
      </div>

      <BarangDiscardDialog open={leaving != null} onClose={() => setLeaving(null)} onDiscard={() => leaving?.()} />
      <Suspense fallback={null}>
        <OpenFromAddress onOpen={() => openEditor(null)} />
      </Suspense>
      <span className="sr-only" aria-live="polite">
        {screen === "data" && view && !emptyKind
          ? t("common.page.range", { from: slice.from, to: slice.to, total: slice.total })
          : ""}
      </span>
    </div>
  );
}

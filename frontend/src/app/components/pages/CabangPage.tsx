"use client";

/**
 * Cabang (SPEC 4.5): every branch, its opening hours, staff count, and AI
 * reference store, with one panel to add or change a branch. Server data only;
 * there are no sample branches. Admin and owner (`routes.tsx`).
 */
import { useMemo, useState } from "react";
import { RevealItem } from "@/app/components/motion/Reveal";
import { useSortedRows } from "@/app/components/ui/data-table";
import { Tabs, TabsContent } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS, hasRole } from "@/app/domain/constants";
import { useCabangActions, useCabangData } from "@/app/hooks/useCabangData";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { CABANG } from "@/app/lib/cabang-ui";
import {
  cabangEmptyKind,
  DEFAULT_CABANG_FILTER,
  emptyForm,
  filterBranches,
  summarize,
  tabCounts,
  type CabangFilter,
  type CabangTab,
} from "@/app/lib/cabang-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { ListCard } from "../ListCard";
import { CabangHeader } from "../cabang/CabangHeader";
import { CabangPanel, type CabangPanelView } from "../cabang/CabangPanel";
import { CabangList, CabangTable, useBranchColumns } from "../cabang/CabangRows";
import { CabangEmpty, CabangErrorNote } from "../cabang/CabangStates";
import { CabangToolbar } from "../cabang/CabangToolbar";

/** What the panel shows: a new branch, or one branch of the list. */
type Opened = { kind: "new" } | { kind: "branch"; id: string; justCreated: boolean };

export function CabangPage() {
  const { user, role } = useAuth();
  const { t, lang } = useTranslation();
  const docked = useBreakpoint("xl");
  const live = useCabangData(Boolean(user));
  const server = useCabangActions();
  const { rows, isRetrying } = live;

  const [filter, setFilter] = useState<CabangFilter>(DEFAULT_CABANG_FILTER);
  const [opened, setOpened] = useState<Opened | null>(null);

  const shown = useMemo(() => (rows ? filterBranches(rows, filter) : []), [rows, filter]);
  const emptyKind = rows ? cabangEmptyKind(rows, filter, shown.length) : null;
  const selectedId = opened?.kind === "branch" ? opened.id : null;

  const view = useMemo<CabangPanelView | null>(() => {
    if (!opened || !rows) return null;
    const blank = emptyForm(rows);
    if (opened.kind === "new") return { key: "new", branch: null, blank, justCreated: false };
    const branch = rows.find((row) => row.id === opened.id);
    return branch ? { key: branch.id, branch, blank, justCreated: opened.justCreated } : null;
  }, [opened, rows]);

  const openBranch = (id: string) => setOpened({ kind: "branch", id, justCreated: false });
  const panel = {
    view,
    server,
    staffHref: hasRole(ROLE_SETS.adminOnly, role) ? "/manajemen-pengguna" : null,
    onClose: () => setOpened(null),
    onCreated: (id: string) => setOpened({ kind: "branch", id, justCreated: true }),
  };
  const lastUpdated =
    live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;
  const sorted = useSortedRows(shown, useBranchColumns());
  const list = { rows: sorted.rows, selectedId, onSelect: openBranch };

  return (
    <div className={CABANG.page}>
      <div className={cn(CABANG.layout, docked && view && CABANG.layoutWithPanel)}>
        <div className={CABANG.main}>
          <CabangHeader
            summary={rows ? summarize(rows) : null}
            factsPending={!rows && !live.isError}
            refreshing={isRetrying}
            onAdd={() => setOpened({ kind: "new" })}
          />
          {live.isError ? (
            <CabangErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={isRetrying} />
          ) : null}

          <Tabs
            value={filter.tab}
            onValueChange={(tab) => setFilter((current) => ({ ...current, tab: tab as CabangTab }))}
            className={CABANG.main}
          >
            <CabangToolbar
              filter={filter}
              counts={rows ? tabCounts(rows) : null}
              onQuery={(query) => setFilter((current) => ({ ...current, query }))}
            />
            <TabsContent value={filter.tab} tabIndex={-1} hidden={!rows && live.isError}>
              <ListCard
                label={t("cabang.list.label")}
                loading={rows ? null : t("cabang.loading")}
                stale={isRetrying}
                empty={
                  <CabangEmpty
                    kind={emptyKind ?? "store"}
                    tab={filter.tab}
                    query={filter.query}
                    onClear={() => setFilter(DEFAULT_CABANG_FILTER)}
                    onAdd={() => setOpened({ kind: "new" })}
                  />
                }
                slice={{ total: shown.length }}
              >
                <RevealItem className="hidden md:block">
                  <CabangTable {...list} headers={sorted.headers} />
                </RevealItem>
                <div className="md:hidden">
                  <CabangList {...list} />
                </div>
              </ListCard>
            </TabsContent>
          </Tabs>
          <p className={CABANG.help}>{t("cabang.help")}</p>
        </div>
        <CabangPanel {...panel} docked={docked} />
      </div>
    </div>
  );
}

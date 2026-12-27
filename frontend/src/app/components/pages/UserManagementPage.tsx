"use client";

/**
 * Pengguna (SPEC 7 Tahap 2, "Manajemen Pengguna"), on real data only:
 * `GET /auth/users` (all accounts in one request), the waiting invites, and
 * the branch list.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { RevealItem } from "@/app/components/motion/Reveal";
import { useSortedRows } from "@/app/components/ui/data-table";
import { Tabs, TabsContent } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { USER_ROLE_VALUES } from "@/app/domain/constants";
import { usePenggunaActions, usePenggunaData, type PenggunaBranch } from "@/app/hooks/usePenggunaData";
import { useTranslation } from "@/app/i18n";
import type { BackendUserListItem, PendingInvite } from "@/app/lib/auth-client";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import {
  branchNameMap,
  branchOptions,
  buildInviteRows,
  buildUserRows,
  DEFAULT_PENGGUNA_FILTER,
  filterUsers,
  isFiltered,
  isListTruncated,
  mergeRows,
  pageOf,
  penggunaEmptyKind,
  penggunaScreen,
  summarize,
  tabCounts,
  type PenggunaFilter,
  type PenggunaTab,
} from "@/app/lib/pengguna-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { ListCard } from "../ListCard";
import { SavedNote } from "../Notes";
import { PenggunaHeader } from "../pengguna/PenggunaHeader";
import { PenggunaPanel, type PanelView } from "../pengguna/PenggunaPanel";
import { PenggunaEmpty, PenggunaErrorNote } from "../pengguna/PenggunaStates";
import { PenggunaToolbar } from "../pengguna/PenggunaToolbar";
import { UserList } from "../pengguna/UserList";
import { roleLabel, UserTable, useUserColumns } from "../pengguna/UserTable";

interface DemoData {
  users: BackendUserListItem[];
  branches: PenggunaBranch[];
}

/**
 * The page fetches; the components only receive data. Sample accounts appear
 * only when `isDemoDataEnabled()`. Admin only (`routes.tsx`).
 */
export function UserManagementPage() {
  const { user } = useAuth();
  const { t, lang } = useTranslation();
  const demo = isDemoDataEnabled();
  const docked = useBreakpoint("xl");

  const [demoData, setDemoData] = useState<DemoData | null>(null);
  useEffect(() => {
    if (!isDemoDataEnabled()) return;
    let cancelled = false;
    void import("@/app/demo/users").then(({ DEMO_USERS, DEMO_USER_BRANCHES }) => {
      if (!cancelled) setDemoData({ users: DEMO_USERS, branches: DEMO_USER_BRANCHES });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const live = usePenggunaData(!demo && Boolean(user));
  const server = usePenggunaActions();
  const users = demo ? (demoData?.users ?? null) : live.users;
  const branches = demo ? (demoData?.branches ?? null) : live.branches;
  const isRetrying = !demo && live.isRetrying;
  const screen =
    !demo && !user
      ? "loading"
      : penggunaScreen({
          hasData: users != null,
          isLoading: demo ? demoData == null : live.isLoading,
          isError: !demo && live.isError,
        });
  const showErrorNote = !demo && live.isError;

  const names = useMemo(() => branchNameMap(branches ?? []), [branches]);
  const invites = demo ? null : live.invites;
  const rows = useMemo(
    () => (users ? mergeRows(buildUserRows(users, names), buildInviteRows(invites ?? [], names)) : []),
    [users, invites, names],
  );
  const counts = useMemo(() => tabCounts(rows), [rows]);
  const options = useMemo(() => branchOptions(rows), [rows]);

  const [filter, setFilter] = useState<PenggunaFilter>(DEFAULT_PENGGUNA_FILTER);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** "Undang pegawai" is open. */
  const [inviting, setInviting] = useState(false);
  /** The invite the form just made: its panel says so and offers the link first. */
  const [created, setCreated] = useState<PendingInvite | null>(null);
  /** Server-confirmed message of a panel that closed itself. */
  const [notice, setNotice] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const updateFilter = (patch: Partial<PenggunaFilter>) => {
    setFilter((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const clearFilters = () => updateFilter({ query: "", role: null, storeNbr: null });
  const goToPage = (next: number) => {
    setPage(next);
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  const deferredQuery = useDeferredValue(filter.query);
  const activeFilter = useMemo(() => ({ ...filter, query: deferredQuery }), [filter, deferredQuery]);
  const filtered = useMemo(() => filterUsers(rows, activeFilter), [rows, activeFilter]);
  const sorted = useSortedRows(filtered, useUserColumns());
  const slice = pageOf(sorted.rows, page);
  const emptyKind = users ? penggunaEmptyKind(rows, activeFilter, filtered.length) : null;
  const selectedRow = rows.find((row) => row.id === selectedId) ?? null;
  const panelView = useMemo<PanelView | null>(() => {
    if (inviting) return { kind: "form" };
    return selectedRow
      ? { kind: "row", row: selectedRow, created: selectedRow.id === created?.id ? created : null }
      : null;
  }, [inviting, selectedRow, created]);

  const openRow = (id: string | null) => {
    setSelectedId(id);
    setInviting(false);
    setCreated(null);
    setNotice(null);
  };
  const openInviteForm = () => {
    openRow(null);
    setInviting(true);
  };
  const showNewInvite = (invite: PendingInvite) => {
    openRow(invite.id);
    setCreated(invite);
  };
  const panel = {
    view: panelView,
    onClose: () => openRow(null),
    onInvited: showNewInvite,
    onRevoked: (name: string) => {
      openRow(null);
      setNotice(t("pengguna.invite.cancelled", { name }));
    },
    selfId: user?.id ?? null,
    selfTwoFactor: user?.twoFactorEnabled ?? false,
    branches,
    server,
    demo,
  };
  const narrowed = isFiltered(activeFilter) ? { shown: filtered.length, total: counts[activeFilter.tab] } : null;

  const filterSummary = [
    filter.query.trim() ? `“${filter.query.trim()}”` : null,
    filter.role ? roleLabel(t, filter.role) : null,
    filter.storeNbr != null
      ? (names.get(filter.storeNbr) ?? t("pengguna.branch.number", { nbr: filter.storeNbr }))
      : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const lastUpdated =
    users && live.updatedAt != null ? formatClock(wibMinutes(new Date(live.updatedAt).toISOString()), lang) : null;

  return (
    <div className={PENGGUNA.page}>
      <div className={cn(PENGGUNA.layout, docked && panelView && PENGGUNA.layoutWithPanel)}>
        <div className={PENGGUNA.main}>
          <PenggunaHeader
            summary={screen === "data" && rows.length > 0 ? summarize(rows) : null}
            truncatedAt={!demo && users && isListTruncated(users.length) ? users.length : null}
            factsPending={screen === "loading"}
            showDemoChip={demo}
            refreshing={isRetrying}
            onInvite={demo ? null : openInviteForm}
          />

          {notice ? <SavedNote>{notice}</SavedNote> : null}

          {showErrorNote ? (
            <PenggunaErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={isRetrying} />
          ) : null}

          <Tabs
            value={filter.tab}
            onValueChange={(tab) => updateFilter({ tab: tab as PenggunaTab })}
            className={PENGGUNA.main}
          >
            <PenggunaToolbar
              filter={filter}
              counts={screen === "data" ? counts : null}
              roles={USER_ROLE_VALUES}
              branches={options}
              narrowed={narrowed}
              onQuery={(query) => updateFilter({ query })}
              onRole={(role) => updateFilter({ role })}
              onBranch={(storeNbr) => updateFilter({ storeNbr })}
            />
            <TabsContent
              ref={resultsRef}
              value={filter.tab}
              tabIndex={-1}
              hidden={screen === "error"}
              className="scroll-mt-2"
            >
              <ListCard
                label={t("pengguna.page.label")}
                loading={screen === "data" ? null : t("pengguna.loading")}
                stale={isRetrying}
                empty={
                  <PenggunaEmpty
                    kind={emptyKind ?? "store"}
                    tab={filter.tab}
                    filterSummary={filterSummary || null}
                    onClearFilters={clearFilters}
                    onShowAll={() => updateFilter({ tab: "all" })}
                  />
                }
                slice={slice}
                onPage={goToPage}
              >
                <RevealItem className="hidden md:block">
                  <UserTable
                    headers={sorted.headers}
                    rows={slice.items}
                    selectedId={selectedId}
                    onSelect={openRow}
                    onSort={() => setPage(1)}
                  />
                </RevealItem>
                <div className="md:hidden">
                  <UserList rows={slice.items} selectedId={selectedId} onSelect={openRow} />
                </div>
              </ListCard>
            </TabsContent>
          </Tabs>
          <p className={PENGGUNA.help}>{t("pengguna.view_as.help")}</p>
        </div>

        <PenggunaPanel {...panel} docked={docked} />
      </div>

      <span className="sr-only" aria-live="polite">
        {screen === "data" && !emptyKind
          ? t("common.page.range", { from: slice.from, to: slice.to, total: slice.total })
          : ""}
      </span>
    </div>
  );
}

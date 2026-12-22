"use client";

/**
 * Pengguna (SPEC 7 Tahap 2, "Manajemen Pengguna"), on real data only:
 * `GET /auth/users` (all accounts in one request), the waiting invites, and
 * the branch list.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { USER_ROLE_VALUES } from "@/app/domain/constants";
import { usePenggunaActions, usePenggunaData, type PenggunaBranch } from "@/app/hooks/usePenggunaData";
import { useTranslation } from "@/app/i18n";
import type { BackendUserListItem } from "@/app/lib/auth-client";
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
} from "@/app/lib/pengguna-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { PenggunaHeader } from "../pengguna/PenggunaHeader";
import { PenggunaPanel, type PanelView } from "../pengguna/PenggunaPanel";
import { PenggunaEmpty, PenggunaErrorNote, PenggunaPager, PenggunaSkeleton } from "../pengguna/PenggunaStates";
import { PenggunaToolbar } from "../pengguna/PenggunaToolbar";
import { roleLabel } from "../pengguna/UserTable";
import { UserList } from "../pengguna/UserList";
import { UserTable } from "../pengguna/UserTable";

const RESULTS_ID = "pengguna-results";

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
  const [createdId, setCreatedId] = useState<string | null>(null);
  /** Server-confirmed message of a panel that closed itself. */
  const [notice, setNotice] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement>(null);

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
  const slice = pageOf(filtered, page);
  const emptyKind = users ? penggunaEmptyKind(rows, activeFilter, filtered.length) : null;
  const selectedRow = rows.find((row) => row.id === selectedId) ?? null;
  const panelView = useMemo<PanelView | null>(() => {
    if (inviting) return { kind: "form" };
    return selectedRow ? { kind: "row", row: selectedRow, justCreated: selectedRow.id === createdId } : null;
  }, [inviting, selectedRow, createdId]);

  const openRow = (id: string | null) => {
    setSelectedId(id);
    setInviting(false);
    setCreatedId(null);
    setNotice(null);
  };
  const openInviteForm = () => {
    openRow(null);
    setInviting(true);
  };
  const showNewInvite = (inviteId: string) => {
    openRow(inviteId);
    setCreatedId(inviteId);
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

          {notice ? (
            <p role="status" className={PENGGUNA.saved}>
              <span aria-hidden="true" className={PENGGUNA.savedIcon}>
                <Check className={SIZE.iconSm} />
              </span>
              {notice}
            </p>
          ) : null}

          {showErrorNote ? (
            <PenggunaErrorNote lastUpdated={lastUpdated} onRetry={live.retry} retrying={isRetrying} />
          ) : null}

          {screen === "data" ? (
            <div aria-busy={isRetrying} className={cn(PENGGUNA.main, isRetrying && PENGGUNA.stale)}>
              {emptyKind === "store" ? (
                <section className={PENGGUNA.card}>
                  <PenggunaEmpty
                    kind="store"
                    tab={filter.tab}
                    filterSummary={null}
                    onClearFilters={clearFilters}
                    onShowAll={() => updateFilter({ tab: "all" })}
                  />
                </section>
              ) : (
                <>
                  <PenggunaToolbar
                    panelId={RESULTS_ID}
                    filter={filter}
                    counts={counts}
                    roles={USER_ROLE_VALUES}
                    branches={options}
                    narrowed={narrowed}
                    onTab={(tab) => updateFilter({ tab })}
                    onQuery={(query) => updateFilter({ query })}
                    onRole={(role) => updateFilter({ role })}
                    onBranch={(storeNbr) => updateFilter({ storeNbr })}
                  />
                  <section
                    ref={resultsRef}
                    id={RESULTS_ID}
                    role="tabpanel"
                    aria-labelledby={`${RESULTS_ID}-tab-${filter.tab}`}
                    className={cn(PENGGUNA.card, "scroll-mt-2")}
                  >
                    {emptyKind ? (
                      <PenggunaEmpty
                        kind={emptyKind}
                        tab={filter.tab}
                        filterSummary={filterSummary || null}
                        onClearFilters={clearFilters}
                        onShowAll={() => updateFilter({ tab: "all" })}
                      />
                    ) : (
                      <>
                        <div className="hidden md:block">
                          <UserTable rows={slice.items} selectedId={selectedId} onSelect={openRow} />
                        </div>
                        <div className="md:hidden">
                          <UserList rows={slice.items} selectedId={selectedId} onSelect={openRow} />
                        </div>
                        <PenggunaPager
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
                  <p className={PENGGUNA.help}>{t("pengguna.view_as.help")}</p>
                </>
              )}
            </div>
          ) : screen === "loading" ? (
            <PenggunaSkeleton />
          ) : null}
        </div>

        {docked ? <PenggunaPanel {...panel} docked /> : null}
      </div>

      {!docked ? <PenggunaPanel {...panel} docked={false} /> : null}
      <span className="sr-only" aria-live="polite">
        {screen === "data" && !emptyKind
          ? t("pengguna.page.range", { from: slice.from, to: slice.to, total: slice.total })
          : ""}
      </span>
    </div>
  );
}

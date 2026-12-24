"use client";

import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import type { UserRole } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import {
  PENGGUNA_TABS,
  type BranchOption,
  type PenggunaFilter,
  type PenggunaTab,
} from "@/app/lib/pengguna-view";
import { roleLabel } from "./UserTable";

interface PenggunaToolbarProps {
  filter: PenggunaFilter;
  /** null until the list is loaded: no zeros. */
  counts: Record<PenggunaTab, number> | null;
  /** Peran options, in the order of `USER_ROLE_VALUES`. */
  roles: readonly UserRole[];
  branches: BranchOption[];
  /** "3 dari 41" while search, Peran, or Cabang narrows the list; null otherwise. */
  narrowed: { shown: number; total: number } | null;
  onQuery: (query: string) => void;
  onRole: (role: UserRole | null) => void;
  onBranch: (storeNbr: number | null) => void;
}

const ALL = "__all__";

/**
 * Tabs with counts (Semua, Aktif, Undangan, Nonaktif), then one filter row: search,
 * Peran, Cabang (SPEC 4.11).
 */
export function PenggunaToolbar({
  filter,
  counts,
  roles,
  branches,
  narrowed,
  onQuery,
  onRole,
  onBranch,
}: PenggunaToolbarProps) {
  const { t } = useTranslation();
  const tabs = PENGGUNA_TABS.map((id) => ({ id, label: t(`pengguna.tab.${id}`), count: counts?.[id] }));

  return (
    <>
      <TabsList value={filter.tab} aria-label={t("pengguna.tabs.label")}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}{" "}
            {tab.count != null ? <span className={PENGGUNA.tabCount}>{formatNumber(tab.count)}</span> : null}
          </TabsTrigger>
        ))}
      </TabsList>

      <div className={PENGGUNA.filters}>
        <SearchInput
          label={t("pengguna.search.label")}
          value={filter.query}
          onChange={(event) => onQuery(event.target.value)}
          className="md:max-w-60"
        />

        <NativeSelect
          id="role-filter"
          label={t("pengguna.filter.role")}
          value={filter.role ?? ALL}
          onChange={(event) => onRole(roles.find((role) => role === event.target.value) ?? null)}
        >
          <option value={ALL}>{t("pengguna.filter.all")}</option>
          {roles.map((role) => (
            <option key={role} value={role}>
              {roleLabel(t, role)}
            </option>
          ))}
        </NativeSelect>

        <NativeSelect
          id="branch-filter"
          label={t("pengguna.filter.branch")}
          value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
          onChange={(event) => onBranch(event.target.value === ALL ? null : Number(event.target.value))}
        >
          <option value={ALL}>{t("pengguna.filter.all")}</option>
          {branches.map((branch) => (
            <option key={branch.storeNbr} value={String(branch.storeNbr)}>
              {branch.name ?? t("pengguna.branch.number", { nbr: branch.storeNbr })}
            </option>
          ))}
        </NativeSelect>

        {narrowed ? (
          <span className={PENGGUNA.filterCount}>
            {t("pengguna.filter.count", { shown: formatNumber(narrowed.shown), total: formatNumber(narrowed.total) })}
          </span>
        ) : null}
      </div>
    </>
  );
}

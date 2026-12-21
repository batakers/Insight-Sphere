"use client";

import { useRef } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { UserRole } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { tabKeyTarget } from "@/app/lib/inventaris-view";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import {
  PENGGUNA_TABS,
  type BranchOption,
  type PenggunaFilter,
  type PenggunaTab,
} from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import { roleLabel } from "./UserTable";

interface PenggunaToolbarProps {
  /** id of the results section (`role="tabpanel"`); tab ids are `${panelId}-tab-${tab}`. */
  panelId: string;
  filter: PenggunaFilter;
  counts: Record<PenggunaTab, number>;
  /** Peran options, in the order of `USER_ROLE_VALUES`. */
  roles: readonly UserRole[];
  branches: BranchOption[];
  /** "3 dari 41" while search, Peran, or Cabang narrows the list; null otherwise. */
  narrowed: { shown: number; total: number } | null;
  onTab: (tab: PenggunaTab) => void;
  onQuery: (query: string) => void;
  onRole: (role: UserRole | null) => void;
  onBranch: (storeNbr: number | null) => void;
}

const ALL = "__all__";

/**
 * Tabs with counts (Semua, Aktif, Nonaktif), then one filter row: search,
 * Peran, Cabang (SPEC 4.11). On phones the tabs become one grey pill with
 * the device's own picker (board "Transaksi HP"). The Undangan tab waits for
 * the invite API (backend PR 4).
 */
export function PenggunaToolbar({
  panelId,
  filter,
  counts,
  roles,
  branches,
  narrowed,
  onTab,
  onQuery,
  onRole,
  onBranch,
}: PenggunaToolbarProps) {
  const { t } = useTranslation();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs = PENGGUNA_TABS.map((id) => ({ id, label: t(`pengguna.tab.${id}`), count: counts[id] }));

  return (
    <>
      <div role="tablist" aria-label={t("pengguna.tabs.label")} className={PENGGUNA.tabs}>
        {tabs.map((tab, index) => {
          const selected = filter.tab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${panelId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={panelId}
              // Roving tabindex: Tab enters the list once; arrows, Home, and End move and select.
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(tab.id)}
              onKeyDown={(event) => {
                const target = tabKeyTarget(event.key, index, tabs.length);
                if (target == null) return;
                event.preventDefault();
                onTab(tabs[target].id);
                tabRefs.current[target]?.focus();
              }}
              className={cn(PENGGUNA.tab, selected && PENGGUNA.tabActive)}
            >
              {tab.label} <span className={PENGGUNA.tabCount}>{formatNumber(tab.count)}</span>
            </button>
          );
        })}
      </div>

      <div className={PENGGUNA.filters}>
        <label className={PENGGUNA.tabSelect}>
          <span className="sr-only">{t("pengguna.tabs.label")}</span>
          <select
            id="status-tab-select"
            value={filter.tab}
            onChange={(event) => {
              const next = PENGGUNA_TABS.find((tab) => tab === event.target.value);
              if (next) onTab(next);
            }}
            className={PENGGUNA.select}
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {t("pengguna.tab_select.option", { label: tab.label, count: formatNumber(tab.count) })}
              </option>
            ))}
          </select>
          <ChevronDown className={PENGGUNA.selectIcon} aria-hidden="true" />
        </label>

        <label className={PENGGUNA.search}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("pengguna.search.label")}</span>
          <input
            type="search"
            value={filter.query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={t("pengguna.search.label")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={PENGGUNA.searchInput}
          />
        </label>

        <label className={PENGGUNA.selectPill}>
          <span className={PENGGUNA.selectLabel}>{t("pengguna.filter.role")}</span>
          <select
            id="role-filter"
            value={filter.role ?? ALL}
            onChange={(event) => onRole(roles.find((role) => role === event.target.value) ?? null)}
            className={PENGGUNA.select}
          >
            <option value={ALL}>{t("pengguna.filter.all")}</option>
            {roles.map((role) => (
              <option key={role} value={role}>
                {roleLabel(t, role)}
              </option>
            ))}
          </select>
          <ChevronDown className={PENGGUNA.selectIcon} aria-hidden="true" />
        </label>

        <label className={PENGGUNA.selectPill}>
          <span className={PENGGUNA.selectLabel}>{t("pengguna.filter.branch")}</span>
          <select
            id="branch-filter"
            value={filter.storeNbr == null ? ALL : String(filter.storeNbr)}
            onChange={(event) => {
              const value = event.target.value;
              onBranch(value === ALL ? null : Number(value));
            }}
            className={PENGGUNA.select}
          >
            <option value={ALL}>{t("pengguna.filter.all")}</option>
            {branches.map((branch) => (
              <option key={branch.storeNbr} value={String(branch.storeNbr)}>
                {branch.name ?? t("pengguna.branch.number", { nbr: branch.storeNbr })}
              </option>
            ))}
          </select>
          <ChevronDown className={PENGGUNA.selectIcon} aria-hidden="true" />
        </label>

        {narrowed ? (
          <span className={PENGGUNA.filterCount}>
            {t("pengguna.filter.count", { shown: formatNumber(narrowed.shown), total: formatNumber(narrowed.total) })}
          </span>
        ) : null}
      </div>
    </>
  );
}

"use client";

import Link from "next/link";
import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { CELL_PILL, INVENTARIS, LEGEND_SWATCH } from "@/app/lib/inventaris-ui";
import {
  cellMark,
  PROBLEM_STATES,
  type InventarisFilter,
  type InventarisSort,
  type InventarisTab,
  type InventarisView,
} from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

interface InventarisToolbarProps {
  filter: InventarisFilter;
  counts: InventarisView["counts"];
  categories: string[];
  onQuery: (query: string) => void;
  onCategory: (category: string | null) => void;
  onSort: (sort: InventarisSort) => void;
  /** Title of the column the user sorted by; that order wins until another one is chosen here. */
  sortedColumn: string | null;
}

const ALL_CATEGORIES = "__all__";
const COLUMN = "__column__";

/**
 * Tabs with counts, then one filter row: search, Kategori, Urut, and the colour
 * key (SPEC 4.11). Layanan is a link beside the tabs: services have no stock,
 * so they have their own list.
 */
export function InventarisToolbar({ filter, counts, categories, onQuery, onCategory, onSort, sortedColumn }: InventarisToolbarProps) {
  const { t } = useTranslation();
  const tabs: { id: InventarisTab; label: string; count: number }[] = [
    { id: "all", label: t("inventaris.tab.all"), count: counts.products },
    { id: "restock", label: t("inventaris.tab.restock"), count: counts.needsRestock },
  ];
  const legendCounts = { habis: counts.habis, kritis: counts.kritis, pesan_ulang: counts.pesanUlang };

  return (
    <>
      <TabsList
        value={filter.tab}
        aria-label={t("inventaris.tabs.label")}
        after={
          <Link href="/inventaris/layanan" className={INVENTARIS.tabLink}>
            {t("layanan.title")}
          </Link>
        }
      >
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label} <span className={INVENTARIS.tabCount}>{formatNumber(tab.count)}</span>
          </TabsTrigger>
        ))}
      </TabsList>

      <div className={INVENTARIS.filters}>
        <SearchInput
          label={t("inventaris.search.label")}
          value={filter.query}
          onChange={(event) => onQuery(event.target.value)}
          className="md:max-w-72"
        />
        <NativeSelect
          label={t("inventaris.filter.category")}
          value={filter.category ?? ALL_CATEGORIES}
          onChange={(event) => onCategory(event.target.value === ALL_CATEGORIES ? null : event.target.value)}
        >
          <option value={ALL_CATEGORIES}>{t("inventaris.filter.category_all")}</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          label={t("inventaris.filter.sort")}
          value={sortedColumn === null ? filter.sort : COLUMN}
          onChange={(event) => onSort(event.target.value === "name" ? "name" : "critical")}
        >
          {sortedColumn === null ? null : (
            <option value={COLUMN} hidden>
              {t("inventaris.sort.column", { column: sortedColumn })}
            </option>
          )}
          <option value="critical">{t("inventaris.sort.critical")}</option>
          <option value="name">{t("inventaris.sort.name")}</option>
        </NativeSelect>

        <ul aria-label={t("inventaris.legend.label")} className={INVENTARIS.legend}>
          {PROBLEM_STATES.map((state) => (
            <Tip key={state} text={t(`inventaris.legend.tip.${state}`)}>
              <li className={INVENTARIS.legendItem}>
                <span aria-hidden="true" className={cn(LEGEND_SWATCH, CELL_PILL[state])}>
                  {cellMark(state)}
                </span>
                {t(`inventaris.legend.${state}`)}
                <span className="font-medium text-text-primary">{formatNumber(legendCounts[state])}</span>
              </li>
            </Tip>
          ))}
        </ul>
      </div>
    </>
  );
}

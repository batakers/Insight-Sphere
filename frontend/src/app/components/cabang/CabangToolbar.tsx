"use client";

import { SearchInput } from "@/app/components/ui/search-input";
import { TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import { CABANG_TABS, type CabangFilter, type CabangTab } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";

interface CabangToolbarProps {
  filter: CabangFilter;
  /** null until the list is loaded: no zeros. */
  counts: Record<CabangTab, number> | null;
  onQuery: (query: string) => void;
}

/** Tabs with counts and one search box. */
export function CabangToolbar({ filter, counts, onQuery }: CabangToolbarProps) {
  const { t } = useTranslation();
  return (
    <>
      <TabsList value={filter.tab} aria-label={t("cabang.tabs.label")}>
        {CABANG_TABS.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {t(`cabang.tab.${tab}`)}{" "}
            {counts ? <span className={CABANG.tabCount}>{formatNumber(counts[tab])}</span> : null}
          </TabsTrigger>
        ))}
      </TabsList>

      <div className={CABANG.filters}>
        <SearchInput
          label={t("cabang.search")}
          value={filter.query}
          onChange={(event) => onQuery(event.target.value)}
          // Wide enough for "Cari nama, kode, atau alamat".
          className="md:max-w-80"
        />
      </div>
    </>
  );
}

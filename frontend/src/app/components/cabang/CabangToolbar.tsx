"use client";

import { useRef } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import { CABANG_TABS, type CabangFilter, type CabangTab } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";
import { tabKeyTarget } from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

interface CabangToolbarProps {
  /** Id of the results region; the tabs point to it. */
  panelId: string;
  filter: CabangFilter;
  counts: Record<CabangTab, number>;
  onTab: (tab: CabangTab) => void;
  onQuery: (query: string) => void;
}

/** Tabs with counts and one search box; on phones the tabs are the device's own picker. */
export function CabangToolbar({ panelId, filter, counts, onTab, onQuery }: CabangToolbarProps) {
  const { t } = useTranslation();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs = CABANG_TABS.map((id) => ({ id, label: t(`cabang.tab.${id}`), count: formatNumber(counts[id]) }));

  return (
    <>
      <div role="tablist" aria-label={t("cabang.tabs.label")} className={CABANG.tabs}>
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
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(tab.id)}
              onKeyDown={(event) => {
                const target = tabKeyTarget(event.key, index, tabs.length);
                if (target == null) return;
                event.preventDefault();
                onTab(tabs[target].id);
                tabRefs.current[target]?.focus();
              }}
              className={cn(CABANG.tab, selected && CABANG.tabActive)}
            >
              {tab.label} <span className={CABANG.tabCount}>{tab.count}</span>
            </button>
          );
        })}
      </div>

      <div className={CABANG.filters}>
        <label className={CABANG.tabSelect}>
          <span className="sr-only">{t("cabang.tabs.label")}</span>
          <select
            value={filter.tab}
            onChange={(event) => {
              const next = CABANG_TABS.find((tab) => tab === event.target.value);
              if (next) onTab(next);
            }}
            className={CABANG.select}
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {`${tab.label} (${tab.count})`}
              </option>
            ))}
          </select>
          <ChevronDown className={CABANG.selectIcon} aria-hidden="true" />
        </label>
        <label className={CABANG.search}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("cabang.search")}</span>
          <input
            type="search"
            value={filter.query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={t("cabang.search")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={CABANG.searchInput}
          />
        </label>
      </div>
    </>
  );
}

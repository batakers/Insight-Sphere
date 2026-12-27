"use client";

/**
 * Saran restok (SPEC 4.7, Tahap 6): what to buy for the next two weeks, from
 * the shop's own sales of the last four. Advice only: nothing is ordered here.
 */
import { useMemo, useState } from "react";
import { useSortedRows } from "@/app/components/ui/data-table";
import { SearchInput } from "@/app/components/ui/search-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { useBranchScope, usePageOfBranch } from "@/app/hooks/useBranchScope";
import { useRestock } from "@/app/hooks/useRestock";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { saveBlobAsFile } from "@/app/lib/reporting-client";
import { useBreakpoint } from "@/app/lib/responsive";
import { downloadShoppingList } from "@/app/lib/restock-client";
import { RESTOK } from "@/app/lib/restok-ui";
import {
  filterRestok,
  RESTOK_TABS,
  restokCounts,
  restokKey,
  shoppingTotal,
  withQuantity,
  type RestokTab,
} from "@/app/lib/restok-view";
import { todayWib } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { BranchSelect } from "../BranchSelect";
import { DockedPanel } from "../DockedPanel";
import { ListCard } from "../ListCard";
import { EmptyNote, ErrorNote } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";
import { RestokBasket } from "../restok/RestokBasket";
import { RestokDetail } from "../restok/RestokDetail";
import { RestokRows, useRestokColumns } from "../restok/RestokRows";

const fileName = () => `daftar-belanja-${todayWib(Date.now())}.xlsx`;

export function SaranRestokPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const docked = useBreakpoint("xl");
  const scope = useBranchScope();
  const { canChoose, storeNbr } = scope;
  const { advice, isError, isRetrying, retry } = useRestock(storeNbr, Boolean(user));

  const [tab, setTab] = useState<RestokTab>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = usePageOfBranch(storeNbr);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  /** Amounts that differ from the advice, and the items on the shopping list, both by `restokKey`. */
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [download, setDownload] = useState<"idle" | "busy" | "failed">("idle");

  const advised = useMemo(() => advice?.items ?? [], [advice]);
  const items = useMemo(() => advised.map((item) => withQuantity(item, amounts[restokKey(item)])), [advised, amounts]);
  const loading = !advice && !isError;
  // The tabs and the search are there from the start, so the list does not jump down when it arrives.
  const showFilters = loading || items.length > 0;
  const counts = restokCounts(items);
  const showBranch = canChoose && storeNbr === null;
  const selected = items.find((item) => restokKey(item) === selectedKey) ?? null;
  const compact = docked && selected !== null;
  const sorted = useSortedRows(filterRestok(items, { tab, query }), useRestokColumns(showBranch, compact));
  const slice = paginate(sorted.rows, page);
  const total = shoppingTotal(items);
  const basket = items.filter((item) => chosen.has(restokKey(item)));

  const mark = (keys: string[], add: boolean) => {
    setDownload("idle");
    setChosen((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (add) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };
  const showAll = () => {
    setQuery("");
    setTab("all");
    setPage(1);
  };
  const handleDownload = async () => {
    setDownload("busy");
    try {
      saveBlobAsFile(await downloadShoppingList(basket), fileName());
      setDownload("idle");
    } catch {
      setDownload("failed");
    }
  };
  const sample = [t("restok.facts.count", { count: 24, critical: 12 }), t("restok.facts.total", { amount: formatRupiah(4_000_000) })].join(" · ");
  const facts = [
    t("restok.facts.count", { count: formatNumber(counts.all), critical: formatNumber(counts.critical) }),
    t("restok.facts.total", { amount: formatRupiah(total.amount) }),
    ...(total.withoutCost > 0 ? [t("restok.facts.no_cost", { count: formatNumber(total.withoutCost) })] : []),
  ];

  return (
    <div className={RESTOK.page}>
      <div className={cn(RESTOK.layout, compact && RESTOK.layoutWithPanel)}>
        <div className={RESTOK.main}>
          <PageHead
            title={t("restok.title")}
            facts={<PageFacts sample={loading ? sample : null}>{items.length > 0 ? facts.join(" · ") : null}</PageFacts>}
          />

          {isError ? (
            <ErrorNote onRetry={retry} retrying={isRetrying}>
              {t("restok.load_error")}
            </ErrorNote>
          ) : null}

          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value as RestokTab);
              setPage(1);
            }}
            className={RESTOK.main}
          >
            {showFilters ? (
              <TabsList value={tab} aria-label={t("restok.tabs")}>
                {RESTOK_TABS.map((value) => (
                  <TabsTrigger key={value} value={value}>
                    {t(`restok.tab.${value}`)}{" "}
                    {advice ? <span className={RESTOK.tabCount}>{formatNumber(counts[value])}</span> : null}
                  </TabsTrigger>
                ))}
              </TabsList>
            ) : null}

            <div className={RESTOK.filters}>
              {showFilters ? (
                <SearchInput
                  label={t("restok.search")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  className="md:max-w-72"
                />
              ) : null}
              <BranchSelect scope={scope} />
            </div>

            {advice || !isError ? (
              <TabsContent value={tab} tabIndex={-1}>
                <ListCard
                  label={t("restok.title")}
                  loading={advice ? null : t("restok.loading")}
                  empty={
                    items.length > 0 ? (
                      <EmptyNote
                        title={t("restok.no_match")}
                        action={{ label: t(query.trim() ? "common.clear_filters" : "common.show_all"), onClick: showAll }}
                      />
                    ) : (
                      t("restok.empty")
                    )
                  }
                  slice={slice}
                  onPage={setPage}
                >
                  <RestokRows
                    headers={sorted.headers}
                    items={slice.items}
                    selectedKey={selectedKey}
                    onSelect={setSelectedKey}
                    onSort={() => setPage(1)}
                    chosen={chosen}
                    onChoose={mark}
                    showBranch={showBranch}
                    compact={compact}
                  />
                </ListCard>
              </TabsContent>
            ) : null}
          </Tabs>
          {basket.length > 0 ? (
            <RestokBasket
              count={basket.length}
              total={shoppingTotal(basket)}
              state={download}
              onDownload={() => void handleDownload()}
              onClear={() => mark([...chosen], false)}
            />
          ) : null}
          {items.length > 0 ? (
            <p className={RESTOK.help}>
              {advice && advice.total_items > advice.items.length
                ? `${t("restok.help_most_urgent", {
                    shown: formatNumber(advice.items.length),
                    total: formatNumber(advice.total_items),
                  })} `
                : null}
              {t("restok.help")}
            </p>
          ) : null}
        </div>

        <DockedPanel open={selected != null} docked={docked} onClose={() => setSelectedKey(null)}>
          {(frame) =>
            selected && selectedKey && advice ? (
              <RestokDetail
                key={selectedKey}
                advised={advised.find((item) => restokKey(item) === selectedKey) ?? selected}
                item={selected}
                onQuantity={(quantity) => setAmounts((current) => ({ ...current, [selectedKey]: quantity }))}
                chosen={chosen.has(selectedKey)}
                onChoose={(add) => mark([selectedKey], add)}
                dateFrom={advice.date_from}
                onClose={() => setSelectedKey(null)}
                {...frame}
              />
            ) : null
          }
        </DockedPanel>
      </div>
    </div>
  );
}

"use client";

/**
 * Saran restok (SPEC 4.7, Tahap 6): what to buy for the next two weeks, from
 * the shop's own sales of the last four. Advice only: nothing is ordered here.
 */
import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { useBranchScope, usePageOfBranch } from "@/app/hooks/useBranchScope";
import { useRestock } from "@/app/hooks/useRestock";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { RESTOK } from "@/app/lib/restok-ui";
import {
  filterRestok,
  RESTOK_TABS,
  restokCounts,
  restokKey,
  shoppingTotal,
  type RestokTab,
} from "@/app/lib/restok-view";
import { cn } from "@/app/lib/utils";
import { DockedPanel } from "../DockedPanel";
import { PenggunaPager } from "../pengguna/PenggunaStates";
import { RestokDetail } from "../restok/RestokDetail";
import { RestokRows } from "../restok/RestokRows";

const ALL = "";

export function SaranRestokPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const docked = useBreakpoint("xl");
  const { canChoose, picked, storeNbr, branches, choose } = useBranchScope();
  const { advice, isError, isRetrying, retry } = useRestock(storeNbr, Boolean(user));

  const [tab, setTab] = useState<RestokTab>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = usePageOfBranch(storeNbr);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const items = useMemo(() => advice?.items ?? [], [advice]);
  const counts = restokCounts(items);
  const slice = paginate(filterRestok(items, { tab, query }), page);
  const selected = items.find((item) => restokKey(item) === selectedKey) ?? null;
  const total = shoppingTotal(items);
  const facts = [
    t("restok.facts.count", { count: formatNumber(counts.all), critical: formatNumber(counts.critical) }),
    t("restok.facts.total", { amount: formatRupiah(total.amount) }),
    ...(total.withoutCost > 0 ? [t("restok.facts.no_cost", { count: formatNumber(total.withoutCost) })] : []),
  ];

  return (
    <div className={RESTOK.page}>
      <div className={cn(RESTOK.layout, docked && selected && RESTOK.layoutWithPanel)}>
        <div className={RESTOK.main}>
          <div className={RESTOK.header}>
            <div className="min-w-0">
              <h1 className={RESTOK.title}>{t("restok.title")}</h1>
              {items.length > 0 ? <p className={RESTOK.facts}>{facts.join(" · ")}</p> : null}
            </div>
          </div>

          {isError ? (
            <div role="alert" className={RESTOK.formError}>
              <span className="min-w-0 flex-1">{t("restok.load_error")}</span>
              <button type="button" onClick={retry} disabled={isRetrying} className={RESTOK.outlineButton}>
                {t("restok.retry")}
              </button>
            </div>
          ) : null}

          {items.length > 0 ? (
            <div role="group" aria-label={t("restok.tabs")} className={RESTOK.tabs}>
              {RESTOK_TABS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  onClick={() => {
                    setTab(value);
                    setPage(1);
                  }}
                  className={cn(RESTOK.tab, tab === value && RESTOK.tabActive)}
                >
                  {t(`restok.tab.${value}`)} <span className={RESTOK.tabCount}>{formatNumber(counts[value])}</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className={RESTOK.filters}>
            {items.length > 0 ? (
              <label className={RESTOK.search}>
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">{t("restok.search")}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder={t("restok.search")}
                  enterKeyHint="search"
                  autoComplete="off"
                  className={RESTOK.searchInput}
                />
              </label>
            ) : null}
            {canChoose && branches && branches.length > 1 ? (
              <label className={RESTOK.selectPill}>
                <span className={RESTOK.selectLabel}>{t("restok.col.branch")}</span>
                <select
                  value={picked ?? ALL}
                  onChange={(event) => choose(event.target.value === ALL ? null : Number(event.target.value))}
                  className={RESTOK.select}
                >
                  <option value={ALL}>{t("restok.every_branch")}</option>
                  {branches.map((branch) => (
                    <option key={branch.store_nbr} value={branch.store_nbr}>
                      {branch.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className={RESTOK.selectIcon} aria-hidden="true" />
              </label>
            ) : null}
          </div>

          {advice || !isError ? (
            <section aria-label={t("restok.title")} className={RESTOK.card}>
              {!advice ? (
                <div role="status" aria-label={t("restok.loading")} className="flex flex-col gap-3 p-2">
                  {[0, 1, 2, 3].map((row) => (
                    <span key={row} aria-hidden="true" className={cn(RESTOK.skeletonBlock, "h-11 w-full")} />
                  ))}
                </div>
              ) : slice.total === 0 ? (
                <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                  {t(items.length > 0 ? "restok.no_match" : "restok.empty")}
                </p>
              ) : (
                <>
                  <RestokRows
                    items={slice.items}
                    selectedKey={selectedKey}
                    onSelect={setSelectedKey}
                    showBranch={canChoose && storeNbr === null}
                  />
                  <PenggunaPager
                    label={t("restok.title")}
                    from={slice.from}
                    to={slice.to}
                    total={slice.total}
                    page={slice.page}
                    pageCount={slice.pageCount}
                    onPage={setPage}
                  />
                </>
              )}
            </section>
          ) : null}
          {items.length > 0 ? <p className={RESTOK.help}>{t("restok.help")}</p> : null}
        </div>

        <DockedPanel open={selected != null} docked={docked} onClose={() => setSelectedKey(null)}>
          {(frame) =>
            selected && advice ? (
              <RestokDetail
                key={selectedKey}
                item={selected}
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

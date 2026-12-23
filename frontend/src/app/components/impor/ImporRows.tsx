"use client";

import { useRef } from "react";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { IMPORT_TABS, type ImportCounts } from "@/app/lib/impor-view";
import type { ImportedRow, ImportRowStatus } from "@/app/lib/inventory-client";
import { paginate, tabKeyTarget } from "@/app/lib/inventaris-view";
import { OPNAME } from "@/app/lib/opname-ui";
import { cn } from "@/app/lib/utils";
import { PenggunaPager } from "../pengguna/PenggunaStates";

interface ImporRowsProps {
  rows: readonly ImportedRow[];
  counts: ImportCounts;
  tab: ImportRowStatus;
  page: number;
  onTab: (tab: ImportRowStatus) => void;
  onPage: (page: number) => void;
}

const PANEL_ID = "impor-rows";

/** What happens to every row of the file: new, already there, or to be corrected. */
export function ImporRows({ rows, counts, tab, page, onTab, onPage }: ImporRowsProps) {
  const { t } = useTranslation();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slice = paginate(
    rows.filter((row) => row.status === tab),
    page,
  );
  return (
    <>
      <div role="tablist" aria-label={t("impor.tabs")} className={cn(OPNAME.tabs, "flex gap-3 md:gap-5.5")}>
        {IMPORT_TABS.map((id, index) => (
          <button
            key={id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${PANEL_ID}-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={PANEL_ID}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => onTab(id)}
            onKeyDown={(event) => {
              const target = tabKeyTarget(event.key, index, IMPORT_TABS.length);
              if (target == null) return;
              event.preventDefault();
              onTab(IMPORT_TABS[target]);
              tabRefs.current[target]?.focus();
            }}
            className={cn(OPNAME.tab, tab === id && OPNAME.tabActive)}
          >
            {t(`impor.tab.${id}`)}{" "}
            <span className={id === "error" && counts.error > 0 ? OPNAME.tabCountBad : OPNAME.tabCount}>
              {formatNumber(counts[id])}
            </span>
          </button>
        ))}
      </div>
      <section id={PANEL_ID} role="tabpanel" aria-labelledby={`${PANEL_ID}-tab-${tab}`} className={OPNAME.card}>
        {slice.total === 0 ? (
          <p className={OPNAME.empty}>{t("impor.none")}</p>
        ) : (
          <>
            <ul className={OPNAME.rows}>
              {slice.items.map((row) => (
                <li key={row.row} className={OPNAME.row}>
                  <span className={OPNAME.rowText}>
                    {row.name ?? "—"}
                    <span className={OPNAME.sku}>
                      {t("impor.row", { row: row.row })}
                      {row.sku ? ` · ${row.sku}` : null}
                    </span>
                    {row.problems.map((problem) => (
                      <span key={`${problem.column}-${problem.code}`} className={cn(OPNAME.fieldError, "block")}>
                        {t(`impor.problem.${problem.code}`, { column: problem.column, detail: problem.detail ?? "" })}
                      </span>
                    ))}
                  </span>
                  {row.status === "new" ? (
                    <span className={OPNAME.listEnd}>
                      {formatRupiah(row.price ?? 0)}
                      <span className={OPNAME.listStock}>{t("impor.stock", { count: formatNumber(row.stock ?? 0) })}</span>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <PenggunaPager
              label={t("impor.tabs")}
              from={slice.from}
              to={slice.to}
              total={slice.total}
              page={slice.page}
              pageCount={slice.pageCount}
              onPage={onPage}
            />
          </>
        )}
      </section>
    </>
  );
}

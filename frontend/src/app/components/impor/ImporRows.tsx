"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { IMPORT_TABS, type ImportCounts } from "@/app/lib/impor-view";
import type { ImportedRow, ImportRowStatus } from "@/app/lib/inventory-client";
import { paginate } from "@/app/lib/inventaris-view";
import { OPNAME } from "@/app/lib/opname-ui";
import { cn } from "@/app/lib/utils";
import { ListCard } from "../ListCard";

interface ImporRowsProps {
  rows: readonly ImportedRow[];
  counts: ImportCounts;
  tab: ImportRowStatus;
  page: number;
  onTab: (tab: ImportRowStatus) => void;
  onPage: (page: number) => void;
}

/** What happens to every row of the file: new, already there, or to be corrected. */
export function ImporRows({ rows, counts, tab, page, onTab, onPage }: ImporRowsProps) {
  const { t } = useTranslation();
  const slice = paginate(
    rows.filter((row) => row.status === tab),
    page,
  );
  return (
    <Tabs value={tab} onValueChange={(value) => onTab(value as ImportRowStatus)} className={OPNAME.main}>
      <TabsList value={tab} aria-label={t("impor.tabs")}>
        {IMPORT_TABS.map((id) => (
          <TabsTrigger key={id} value={id}>
            {t(`impor.tab.${id}`)}{" "}
            <span className={id === "error" && counts.error > 0 ? OPNAME.tabCountBad : OPNAME.tabCount}>
              {formatNumber(counts[id])}
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={tab} tabIndex={-1}>
        <ListCard label={t("impor.tabs")} loading={null} empty={t("impor.none")} slice={slice} onPage={onPage}>
          <ul className={OPNAME.rows}>
            {slice.items.map((row) => (
              <RevealRow key={row.row} className={OPNAME.row}>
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
              </RevealRow>
            ))}
          </ul>
        </ListCard>
      </TabsContent>
    </Tabs>
  );
}

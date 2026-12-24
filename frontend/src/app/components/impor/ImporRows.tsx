"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Item, ItemActions, ItemContent, ItemDescription } from "@/app/components/ui/item";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { IMPORT_TABS, type ImportCounts } from "@/app/lib/impor-view";
import type { ImportedRow, ImportRowStatus } from "@/app/lib/inventory-client";
import { paginate } from "@/app/lib/inventaris-view";
import { OPNAME } from "@/app/lib/opname-ui";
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
              <Item key={row.row} asChild variant="static" className="flex-wrap items-center gap-y-1 py-2">
                <RevealRow>
                  <ItemContent className="text-body leading-tight break-words">
                    {row.name ?? "—"}
                    <span className={OPNAME.sku}>
                      {t("impor.row", { row: row.row })}
                      {row.sku ? ` · ${row.sku}` : null}
                    </span>
                    {row.problems.map((problem) => (
                      <ItemDescription key={`${problem.column}-${problem.code}`} className="mt-1.5 text-danger-text">
                        {t(`impor.problem.${problem.code}`, { column: problem.column, detail: problem.detail ?? "" })}
                      </ItemDescription>
                    ))}
                  </ItemContent>
                  {row.status === "new" ? (
                    <ItemActions>
                      {formatRupiah(row.price ?? 0)}
                      <span className={OPNAME.listStock}>{t("impor.stock", { count: formatNumber(row.stock ?? 0) })}</span>
                    </ItemActions>
                  ) : null}
                </RevealRow>
              </Item>
            ))}
          </ul>
        </ListCard>
      </TabsContent>
    </Tabs>
  );
}

"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { GERAK, GERAK_TAG } from "@/app/lib/pergerakan-ui";
import type { GerakRow } from "@/app/lib/pergerakan-view";
import { noteLabel, personLabel, quantityLabel, stockLabel } from "./gerak-text";

/** Phone layout (< 768 px): time, product with its note, branch, and person, then the quantity and what remains. */
export function GerakList({ rows }: { rows: GerakRow[] }) {
  const { t, lang } = useTranslation();
  return (
    <ul aria-label={t("gerak.table.label")} className={GERAK.list}>
      {rows.map((row) => (
        <Item key={row.id} asChild variant="static">
          <RevealRow>
            <span className={GERAK.listTime}>{formatClock(row.minutes, lang)}</span>
            <ItemContent>
              <ItemTitle className="text-body leading-tight">{row.product}</ItemTitle>
              <ItemDescription>{noteLabel(t, row)}</ItemDescription>
              <ItemDescription>
                {row.branch} · {personLabel(t, row)}
              </ItemDescription>
              <span className="mt-1.5 block">
                <Badge className={GERAK_TAG[row.kind]}>{t(`gerak.kind.${row.kind}`)}</Badge>
              </span>
            </ItemContent>
            <ItemActions>
              <span className="font-medium whitespace-nowrap">{quantityLabel(row)}</span>
              <span className={GERAK.listStock}>{t("gerak.list.stock", { stock: stockLabel(row) })}</span>
            </ItemActions>
          </RevealRow>
        </Item>
      ))}
    </ul>
  );
}

"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { formatWib } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem } from "@/app/lib/promos-client";
import { PromoStatus, useCutText, useTargetText } from "./PromoStatus";

interface PromoRowsProps {
  promos: readonly PromoItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  branchText: (storeNbrs: readonly number[]) => string;
}

/** One row per promo at every width: what it is for, when, the cut, and how much it was used. */
export function PromoRows({ promos, selectedId, onSelect, branchText }: PromoRowsProps) {
  const { t, lang } = useTranslation();
  const cutText = useCutText();
  const targetText = useTargetText();
  return (
    <ul className={PROMO.list}>
      {promos.map((promo) => (
        <RevealRow key={promo.id}>
          <Item asChild className="items-start">
            <button type="button" aria-pressed={promo.id === selectedId} onClick={() => onSelect(promo.id)}>
              <ItemContent>
                <ItemTitle>{promo.name}</ItemTitle>
                <ItemDescription>{targetText(promo)}</ItemDescription>
                <ItemDescription>
                  {t("promo.period", { start: formatWib(promo.starts_at, lang), end: formatWib(promo.ends_at, lang) })} ·{" "}
                  {branchText(promo.store_nbrs)}
                </ItemDescription>
                {promo.sold_quantity > 0 ? (
                  <ItemDescription>
                    {t("promo.used", {
                      count: formatNumber(promo.sold_quantity),
                      amount: formatRupiah(-promo.promo_amount),
                    })}
                  </ItemDescription>
                ) : null}
              </ItemContent>
              <ItemActions>
                <span className={PROMO.cut}>{cutText(promo)}</span>
                <PromoStatus status={promo.status} />
              </ItemActions>
            </button>
          </Item>
        </RevealRow>
      ))}
    </ul>
  );
}

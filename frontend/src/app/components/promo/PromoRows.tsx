"use client";

import { RevealGroup, RevealRow } from "@/app/components/motion/Reveal";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { formatWib } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem } from "@/app/lib/promos-client";
import { cn } from "@/app/lib/utils";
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
    <RevealGroup>
      <ul className={PROMO.list}>
        {promos.map((promo) => (
          <RevealRow key={promo.id}>
            <button
              type="button"
              aria-pressed={promo.id === selectedId}
              onClick={() => onSelect(promo.id)}
              className={cn(PROMO.listItem, "items-start", promo.id === selectedId && PROMO.listItemSelected)}
            >
              <span className={PROMO.listText}>
                {promo.name}
                <span className={PROMO.meta}>{targetText(promo)}</span>
                <span className={PROMO.meta}>
                  {t("promo.period", { start: formatWib(promo.starts_at, lang), end: formatWib(promo.ends_at, lang) })} ·{" "}
                  {branchText(promo.store_nbrs)}
                </span>
                {promo.sold_quantity > 0 ? (
                  <span className={PROMO.meta}>
                    {t("promo.used", {
                      count: formatNumber(promo.sold_quantity),
                      amount: formatRupiah(-promo.promo_amount),
                    })}
                  </span>
                ) : null}
              </span>
              <span className={PROMO.priceEnd}>
                <span className={PROMO.cut}>{cutText(promo)}</span>
                <PromoStatus status={promo.status} />
              </span>
            </button>
          </RevealRow>
        ))}
      </ul>
    </RevealGroup>
  );
}

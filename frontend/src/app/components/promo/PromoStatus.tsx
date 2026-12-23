"use client";

import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem, PromoStatus as Status } from "@/app/lib/promos-client";

export function PromoStatus({ status }: { status: Status }) {
  const { t } = useTranslation();
  return <span className={PROMO.status[status]}>{t(`promo.status.${status}`)}</span>;
}

/** "-15%" or "-Rp 5.000". */
export function useCutText() {
  const { lang } = useTranslation();
  return (promo: Pick<PromoItem, "kind" | "value">) =>
    promo.kind === "percent"
      ? `-${promo.value.toLocaleString(lang === "ID" ? "id-ID" : "en-US", { maximumFractionDigits: 2 })}%`
      : formatRupiah(-promo.value);
}

/** What the promo is for: one name, or the first name and how many more. */
export function useTargetText() {
  const { t } = useTranslation();
  return (promo: PromoItem) => {
    const names = promo.target === "category" ? promo.categories : promo.products.map((product) => product.name);
    const list = names.length > 1 ? t("promo.more", { name: names[0], count: names.length - 1 }) : names[0];
    return `${t(`promo.target.${promo.target}`)} · ${list}`;
  };
}

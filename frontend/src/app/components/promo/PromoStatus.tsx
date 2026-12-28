"use client";

import { useTranslation } from "@/app/i18n";
import { Badge } from "@/app/components/ui/badge";
import { formatRupiah } from "@/app/lib/format";
import type { PromoItem, PromoStatus as Status } from "@/app/lib/promos-client";

const STATUS = { running: "lime", scheduled: "muted", finished: "outline" } as const;

export function PromoStatus({ status }: { status: Status }) {
  const { t } = useTranslation();
  return <Badge variant={STATUS[status]}>{t(`promo.status.${status}`)}</Badge>;
}

/** "-15%" or "-Rp 5.000". */
export function useCutText() {
  const { lang } = useTranslation();
  return (promo: Pick<PromoItem, "kind" | "value">) =>
    promo.kind === "percent"
      ? `-${promo.value.toLocaleString(lang === "ID" ? "id-ID" : "en-US", { maximumFractionDigits: 2 })}%`
      : formatRupiah(-promo.value);
}

export function targetNames(promo: PromoItem): string[] {
  return promo.target === "category" ? promo.categories : promo.products.map((product) => product.name);
}

/** What the promo is for: one name, or the first name and how many more. */
export function useTargetSummary() {
  const { t } = useTranslation();
  return (promo: PromoItem) => {
    const [name] = targetNames(promo);
    return promo.target_count > 1 ? t("promo.more", { name, count: promo.target_count - 1 }) : name;
  };
}

export function useTargetText() {
  const { t } = useTranslation();
  const summary = useTargetSummary();
  return (promo: PromoItem) => `${t(`promo.target.${promo.target}`)} · ${summary(promo)}`;
}

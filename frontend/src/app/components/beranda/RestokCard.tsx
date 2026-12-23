"use client";

import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import { useRestock } from "@/app/hooks/useRestock";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { RESTOK } from "@/app/lib/restok-ui";
import { mostUrgent, runsOut } from "@/app/lib/restok-view";

/** The most urgent item to buy (board "Beranda"). Hidden while nothing runs out within a week. */
export function RestokCard({ storeNbr }: { storeNbr: number | null }) {
  const { t } = useTranslation();
  const { advice } = useRestock(storeNbr, true);
  const item = advice ? mostUrgent(advice.items) : null;
  if (!advice || !item) return null;
  const left = runsOut(item);

  return (
    <section aria-labelledby="restok-card-title" className={RESTOK.hero}>
      <div className={RESTOK.heroTop}>
        <h2 id="restok-card-title" className={RESTOK.heroTitle}>
          <Lightbulb className="size-4" aria-hidden="true" />
          {t("restok.title")}
        </h2>
        <span className="text-caption">{t("restok.card.count", { count: formatNumber(advice.items.length) })}</span>
      </div>
      <p className={RESTOK.heroText}>
        {t(left.key.replace(".left.", ".card."), {
          name: item.name,
          branch: item.branch_name,
          count: left.params?.count ?? 0,
        })}
      </p>
      <div className={RESTOK.heroEnd}>
        <span className="text-small tabular-nums">
          {t("restok.card.facts", {
            stock: formatNumber(item.current_stock),
            unit: item.unit,
            weekly: formatNumber(item.weekly_average),
          })}
        </span>
        <Link href="/saran-restok" aria-label={t("restok.card.open")} className={RESTOK.heroLink}>
          <ArrowRight className="size-4.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

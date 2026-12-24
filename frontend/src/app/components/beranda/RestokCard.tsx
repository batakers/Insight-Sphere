"use client";

import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import { RevealGroup } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { useRestock } from "@/app/hooks/useRestock";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { mostUrgent, runsOut } from "@/app/lib/restok-view";

/**
 * The most urgent item to buy (board "Beranda"), the one lime card of the
 * page. Hidden while nothing runs out within a week. Its answer comes after
 * the rest, so it has its own entrance.
 */
export function RestokCard({ storeNbr }: { storeNbr: number | null }) {
  const { t } = useTranslation();
  const { advice } = useRestock(storeNbr, true);
  const item = advice ? mostUrgent(advice.items) : null;
  if (!advice || !item) return null;
  const left = runsOut(item);

  return (
    <RevealGroup>
      <Card tone="lime" aria-labelledby="restok-card-title" className="flex flex-col gap-3 py-4.5 sm:py-4.5">
        <CardContent className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="restok-card-title" className="m-0 flex items-center gap-2 text-small font-medium">
            <Lightbulb className="size-4" aria-hidden="true" />
            {t("restok.title")}
          </h2>
          <span className="text-caption">{t("restok.card.count", { count: formatNumber(advice.items.length) })}</span>
        </CardContent>
        <CardContent className="font-display text-display-md leading-tight font-extrabold">
          {t(left.key.replace(".left.", ".card."), {
            name: item.name,
            branch: item.branch_name,
            count: left.params?.count ?? 0,
          })}
        </CardContent>
        <CardContent className="flex items-center justify-between gap-3">
          <span className="text-small tabular-nums">
            {t("restok.card.facts", {
              stock: formatNumber(item.current_stock),
              unit: item.unit,
              weekly: formatNumber(item.weekly_average),
            })}
          </span>
          <Button asChild size="icon" className="bg-on-lime text-brand-lime">
            <Link href="/saran-restok" aria-label={t("restok.card.open")}>
              <ArrowRight className="size-4.5" aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </RevealGroup>
  );
}

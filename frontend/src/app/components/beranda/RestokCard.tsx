"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { RestockResponse } from "@/app/lib/restock-client";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { mostUrgent, runsOut } from "@/app/lib/restok-view";

/**
 * The most urgent item to buy (board "Beranda"). Hidden while nothing runs out
 * within a week.
 */
export function RestokCard({ advice }: { advice: RestockResponse }) {
  const { t } = useTranslation();
  const item = mostUrgent(advice.items);
  if (!item) return null;
  const left = runsOut(item);

  return (
    <Card aria-labelledby="restok-card-title" className="flex flex-col gap-2.5">
      <CardContent className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle id="restok-card-title">{t("restok.title")}</CardTitle>
        <span className="text-caption text-text-secondary">{t("restok.card.count", { count: formatNumber(advice.items.length) })}</span>
      </CardContent>
      <CardContent className="text-body-lg font-medium">
        {t(left.key.replace(".left.", ".card."), {
          name: item.name,
          branch: item.branch_name,
          count: left.params?.count ?? 0,
        })}
      </CardContent>
      <CardContent className="flex items-center justify-between gap-3">
        <span className="text-small text-text-secondary tabular-nums">
          {t("restok.card.facts", {
            stock: formatNumber(item.current_stock),
            unit: item.unit,
            weekly: formatNumber(item.weekly_average),
          })}
        </span>
        <Button asChild variant="outline" size="icon">
          <Link href="/saran-restok" aria-label={t("restok.card.open")}>
            <ArrowRight className="size-4.5" aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

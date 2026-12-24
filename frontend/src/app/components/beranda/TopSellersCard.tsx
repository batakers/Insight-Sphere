"use client";

import { RevealBar, RevealRow } from "@/app/components/motion/Reveal";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import type { TopProductRow } from "@/app/lib/beranda-view";
import { formatRupiahJuta } from "@/app/lib/format";
import { cn } from "@/app/lib/utils";

/** "Terlaris": today's top 5 by revenue with slim 3 px share bars. */
export function TopSellersCard({ rows }: { rows: TopProductRow[] }) {
  const { t } = useTranslation();
  return (
    <Card aria-labelledby="beranda-top-title">
      <CardContent className={cn(BERANDA.cardHead, "items-center")}>
        <CardTitle id="beranda-top-title" className={BERANDA.cardTitle}>
          {t("beranda.top.title")}
        </CardTitle>
        <span className="text-caption text-text-secondary">{t("beranda.top.subtitle")}</span>
      </CardContent>
      {rows.length === 0 ? (
        <p className="mt-4 text-body text-text-secondary">{t("beranda.top.empty")}</p>
      ) : (
        <ol className="mt-3.5 flex flex-col gap-3 md:gap-3.5">
          {rows.map((row) => (
            <RevealRow key={row.productId}>
              <div className="flex justify-between gap-3 text-body">
                <span className="min-w-0 truncate">{row.name}</span>
                <span className="shrink-0 font-medium tabular-nums">{formatRupiahJuta(row.revenue)}</span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-0.75 rounded-full bg-chart-track">
                <RevealBar className="h-0.75 rounded-full bg-chart-series" style={{ width: `${row.sharePct}%` }} />
              </div>
            </RevealRow>
          ))}
        </ol>
      )}
    </Card>
  );
}

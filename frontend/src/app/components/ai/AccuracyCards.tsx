"use client";

import { CountUp } from "@/app/components/motion/CountUp";
import { RevealGroup } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Card, CardContent } from "@/app/components/ui/card";
import { useTranslation } from "@/app/i18n";
import type { HorizonAccuracy } from "@/app/lib/ai-client";
import { AI } from "@/app/lib/ai-ui";
import { formatAmount, formatChange, formatShare } from "@/app/lib/ai-view";
import { verdictOf } from "@/app/lib/mlops-view";
import { MOTION_MS } from "@/app/lib/motion";

const VERDICT = { better: "lime", worse: "warning", same: "muted" } as const;
/** Tenths of a percent: counting up shows "3,1%", "7,4%", not only whole steps. */
const fromTenths = (tenths: number) => formatShare(tenths / 1000);

/** How far off the model was per period, next to the simplest forecast there is. */
export function AccuracyCards({ accuracy }: { accuracy: readonly HorizonAccuracy[] }) {
  const { t } = useTranslation();
  return (
    <RevealGroup role="group" aria-label={t("mlops.accuracy")} className={AI.cards}>
      {accuracy.map((row, index) => {
        const verdict = verdictOf(row);
        const title = `mlops-ahead-${row.horizon_days}`;
        return (
          <Card key={row.horizon_days} aria-labelledby={title}>
            <CardContent>
              <h2 id={title} className={AI.factLabel}>
                {t("mlops.ahead", { count: row.horizon_days })}
              </h2>
            </CardContent>
            <CardContent className={AI.accuracyValue}>
              <CountUp
                value={Math.round(row.wape * 1000)}
                format={fromTenths}
                delay={MOTION_MS.base + (index + 1) * MOTION_MS.stagger}
              />
            </CardContent>
            <CardContent>
              <p className={AI.panelMeta}>{t("mlops.usual", { share: formatShare(row.usual_wape) })}</p>
              <p className={AI.chips}>
                <Badge variant={VERDICT[verdict]}>{t(`mlops.verdict.${verdict}`)}</Badge>
              </p>
              <p className={AI.panelMeta}>
                {t("mlops.more", {
                  mae: formatAmount(row.mae),
                  bias: row.bias === 0 ? "0%" : formatChange(row.bias),
                  r2: row.r2.toLocaleString("id-ID", { maximumFractionDigits: 2 }),
                })}
              </p>
            </CardContent>
          </Card>
        );
      })}
    </RevealGroup>
  );
}

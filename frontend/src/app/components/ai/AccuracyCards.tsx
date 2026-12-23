"use client";

import { useTranslation } from "@/app/i18n";
import type { HorizonAccuracy } from "@/app/lib/ai-client";
import { AI } from "@/app/lib/ai-ui";
import { formatAmount, formatChange, formatShare } from "@/app/lib/ai-view";
import { verdictOf } from "@/app/lib/mlops-view";

/** How far off the model was per period, next to the simplest forecast there is. */
export function AccuracyCards({ accuracy }: { accuracy: readonly HorizonAccuracy[] }) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t("mlops.accuracy")} className={AI.cards}>
      {accuracy.map((row) => {
        const verdict = verdictOf(row);
        return (
          <li key={row.horizon_days} className={AI.accuracyCard}>
            <h2 className={AI.factLabel}>{t("mlops.ahead", { count: row.horizon_days })}</h2>
            <p className={AI.accuracyValue}>{formatShare(row.wape)}</p>
            <p className={AI.panelMeta}>{t("mlops.usual", { share: formatShare(row.usual_wape) })}</p>
            <p className={AI.chips}>
              <span className={AI.verdict[verdict]}>{t(`mlops.verdict.${verdict}`)}</span>
            </p>
            <p className={AI.panelMeta}>
              {t("mlops.more", {
                mae: formatAmount(row.mae),
                bias: row.bias === 0 ? "0%" : formatChange(row.bias),
                r2: row.r2.toLocaleString("id-ID", { maximumFractionDigits: 2 }),
              })}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

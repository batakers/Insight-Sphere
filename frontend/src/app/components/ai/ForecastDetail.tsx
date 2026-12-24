"use client";

import { X } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { SheetTitle } from "@/app/components/ui/sheet";
import { WindowBars } from "@/app/components/ui/window-bars";
import { useTranslation } from "@/app/i18n";
import type { Forecast } from "@/app/lib/ai-client";
import { AI } from "@/app/lib/ai-ui";
import { familyKey, forecastBars, formatAmount, formatEffect } from "@/app/lib/ai-view";
import { ChangeTag, useDriverText } from "./ForecastRows";

interface ForecastDetailProps {
  item: Forecast;
  /** First day of the forecast. */
  dateFrom: string;
  /** "24–30 Des". */
  dates: string;
  horizon: number;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
}

/** How the forecast compares with the weeks before, and what moved it. */
export function ForecastDetail({ item, dateFrom, dates, horizon, onClose, inDialog, titleId }: ForecastDetailProps) {
  const { t, lang } = useTranslation();
  const reason = useDriverText(horizon);
  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={AI.panelTitle}>
      {t(familyKey(item.family))}
    </h2>
  );

  return (
    <>
      <div className={AI.panelHead}>
        <div className="min-w-0">
          {inDialog ? <SheetTitle asChild>{heading}</SheetTitle> : heading}
          <p className={AI.panelMeta}>
            {item.branch_name} · {dates}
          </p>
          <p className={AI.chips}>
            <ChangeTag item={item} />
            <Badge variant="warning">{t("ai.demo")}</Badge>
          </p>
        </div>
        <Button variant="secondary" size="icon" onClick={onClose} aria-label={t("ai.close")}>
          <X aria-hidden="true" />
        </Button>
      </div>

      <dl className={AI.facts3}>
        {[
          [t("ai.fact.total", { count: horizon }), formatAmount(item.total)],
          [t("ai.fact.per_day"), formatAmount(item.total / horizon)],
          [t("ai.fact.previous", { count: horizon }), item.previous === null ? "—" : formatAmount(item.previous)],
        ].map(([label, value]) => (
          <div key={label} className={AI.fact}>
            <dt className={AI.factLabel}>{label}</dt>
            <dd className={AI.factValue}>{value}</dd>
          </div>
        ))}
      </dl>

      <div className={AI.box}>
        <h3 className={AI.boxTitle}>{t("ai.chart", { count: horizon })}</h3>
        <WindowBars
          bars={forecastBars(item, { date_from: dateFrom, horizon_days: horizon }, lang).map((bar) => ({
            label: bar.label,
            value: formatAmount(bar.amount),
            percent: bar.percent,
            forecast: bar.isForecast ? t("ai.col.forecast") : undefined,
          }))}
        />
      </div>

      <div>
        <h3 className={AI.boxTitle}>{t("ai.why.title")}</h3>
        <p className={AI.sum}>
          {t("ai.why.sum", { forecast: formatAmount(item.total / horizon), usual: formatAmount(item.usual) })}
        </p>
        <ul className={AI.drivers}>
          {item.drivers.map((driver) => (
            <li key={driver.factor} className={AI.driver}>
              <span className="min-w-0">{reason(driver)}</span>
              <span className={AI.effect}>{formatEffect(driver.effect)}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className={AI.help}>{t("ai.reference", { store: item.favorita_store })}</p>
    </>
  );
}

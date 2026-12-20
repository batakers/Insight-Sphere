"use client";

import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import { formatClock, type HourlyView } from "@/app/lib/beranda-view";
import { formatRupiahJuta } from "@/app/lib/format";
import { cn } from "@/app/lib/utils";

interface HourlyRevenueCardProps {
  hourly: HourlyView;
  lang: "ID" | "EN";
}

const hourLabel = (hour: number) => String(hour).padStart(2, "0");

/**
 * "Omzet per jam" (SPEC 4.11): pale bars with a 3 px charcoal cap, heights
 * proportional to the highest hour (nothing is clipped), the running hour
 * dashed without fill, yesterday as a dashed grey step line. Hours still to
 * come are only drawn on the desktop board.
 */
export function HourlyRevenueCard({ hourly, lang }: HourlyRevenueCardProps) {
  const { t } = useTranslation();
  const asOf = formatClock(hourly.asOfMinutes, lang);
  const peakLabel = hourly.peak
    ? t("beranda.hourly.peak", { hour: formatClock(hourly.peak.hour * 60, lang), value: formatRupiahJuta(hourly.peak.revenue) })
    : null;

  const ariaList = hourly.bars
    .map((bar) => {
      const value = formatRupiahJuta(bar.revenue);
      const item = bar.isPartial
        ? t("beranda.hourly.aria_partial", { hour: hourLabel(bar.hour), time: asOf, value })
        : t("beranda.hourly.aria_item", { hour: hourLabel(bar.hour), value });
      return bar.isPeak ? `${item} ${t("beranda.hourly.aria_peak")}` : item;
    })
    .join(", ");
  const ariaLabel = t("beranda.hourly.aria", {
    time: asOf,
    list: ariaList,
    yesterday: formatRupiahJuta(hourly.yesterdayTotal),
  });
  const showFuture = hourly.futureHours.length > 0;

  return (
    <section className={cn(BERANDA.card, BERANDA.cardPad)} aria-labelledby="beranda-hourly-title">
      <div className={cn(BERANDA.cardHead, "items-center")}>
        <h2 id="beranda-hourly-title" className={BERANDA.cardTitle}>
          <span aria-hidden="true" className={BERANDA.titleMark} />
          {t("beranda.hourly.title")}
        </h2>
        <div className={BERANDA.legend}>
          <span className={BERANDA.legendItem}>
            <span
              aria-hidden="true"
              className="h-3.5 w-3 rounded-t-xs rounded-b-[2px] bg-bg-muted shadow-[inset_0_2px_0_var(--color-chart-series)]"
            />
            {t("beranda.hourly.today")}
          </span>
          <span className={BERANDA.legendItem}>
            <span aria-hidden="true" className="h-0 w-4 border-t-2 border-dashed border-chart-compare" />
            {t("beranda.hourly.yesterday")}
          </span>
          {peakLabel ? <span className="tabular-nums">{peakLabel}</span> : null}
        </div>
      </div>

      {hourly.scaleMax === 0 ? (
        <p className="mt-6 mb-4 text-body text-text-secondary">{t("beranda.hourly.empty")}</p>
      ) : (
        <div role="img" aria-label={ariaLabel} className="mt-3.5">
          <div className="flex h-37.5 items-end gap-1.5 pt-3 md:h-42.5 md:gap-2 xl:pt-7">
            {hourly.bars.map((bar) => (
              <div key={bar.hour} className="relative flex h-full flex-1 items-end justify-center">
                <span
                  className={cn(
                    "block w-full max-w-8.5 rounded-t-sm rounded-b-xs",
                    bar.isPartial
                      ? "outline-[1.5px] outline-dashed outline-text-secondary -outline-offset-[1.5px]"
                      : "bg-bg-muted shadow-[inset_0_3px_0_var(--color-chart-series)]",
                  )}
                  style={{ height: `${bar.heightPct}%`, minHeight: bar.revenue > 0 ? 3 : 0 }}
                />
                {bar.yesterdayRevenue > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -inset-x-1 h-0 border-t-2 border-dashed border-chart-compare"
                    style={{ bottom: `${bar.yesterdayPct}%` }}
                  />
                ) : null}
                {bar.isPartial && showFuture ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-1.5 z-1 hidden rounded-full bg-action-ink px-2.5 py-0.75 text-micro whitespace-nowrap text-on-ink tabular-nums xl:block"
                    style={{ bottom: `calc(${bar.heightPct}% + 10px)` }}
                  >
                    {t("beranda.hourly.partial_tip", {
                      value: formatRupiahJuta(bar.revenue),
                      time: asOf,
                      yesterday: formatRupiahJuta(bar.yesterdayRevenue),
                    })}
                  </span>
                ) : null}
              </div>
            ))}
            {hourly.futureHours.map((hour) => (
              <div key={hour} aria-hidden="true" className="hidden h-full flex-1 xl:block" />
            ))}
          </div>
          <div aria-hidden="true" className="mt-1.5 flex gap-1.5 md:gap-2">
            {hourly.bars.map((bar) => (
              <span
                key={bar.hour}
                className={cn(
                  "flex-1 text-center text-micro font-normal text-text-secondary tabular-nums",
                  bar.hour === hourly.currentHour && "font-medium text-text-primary",
                )}
              >
                {hourLabel(bar.hour)}
              </span>
            ))}
            {hourly.futureHours.map((hour) => (
              <span
                key={hour}
                className="hidden flex-1 text-center text-micro font-normal text-text-secondary tabular-nums xl:block"
              >
                {hourLabel(hour)}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

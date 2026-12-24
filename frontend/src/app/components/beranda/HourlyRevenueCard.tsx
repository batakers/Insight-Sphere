"use client";

import dynamic from "next/dynamic";
import { WhenVisible } from "@/app/components/ui/when-visible";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { ChartMissing } from "@/app/components/ui/chart-missing";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import { formatClock, type HourBar, type HourlyView } from "@/app/lib/beranda-view";
import { CHART_AXIS_PX } from "@/app/lib/charts";
import { formatRupiahJuta } from "@/app/lib/format";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";

/** Recharts comes after the page: the cards and their numbers do not wait for it. Its space is reserved below. */
const HourlyBars = dynamic(
  () => import("./HourlyBars").then((module) => module.HourlyBars, () => ChartMissing),
  { ssr: false },
);

/** The tallest bar (px), and the room above it: more when the chip of the running hour stands there. */
const PLOT_PX = 142;
const TOP_PX = 12;
const CHIP_ROOM_PX = 28;
const CHIP_GAP_PX = 10;
/** Past this part of the axis the chip grows to the left, or it would leave the card. */
const CHIP_TURN = 0.6;

interface HourlyRevenueCardProps {
  hourly: HourlyView;
  lang: "ID" | "EN";
}

const hourLabel = (hour: number) => String(hour).padStart(2, "0");

/**
 * "Omzet per jam" (SPEC 4.11): pale bars with a 3 px charcoal cap, heights
 * proportional to the highest hour (nothing is clipped), the running hour
 * dashed, yesterday as a dashed grey step line. Hours still to come are only
 * drawn on the desktop board.
 */
export function HourlyRevenueCard({ hourly, lang }: HourlyRevenueCardProps) {
  const { t } = useTranslation();
  const desktop = useBreakpoint("xl");
  const asOf = formatClock(hourly.asOfMinutes, lang);
  const peakLabel = hourly.peak
    ? t("beranda.hourly.peak", { hour: formatClock(hourly.peak.hour * 60, lang), value: formatRupiahJuta(hourly.peak.revenue) })
    : null;

  const barText = (bar: HourBar) => {
    const value = formatRupiahJuta(bar.revenue);
    const item = bar.isPartial
      ? t("beranda.hourly.aria_partial", { hour: hourLabel(bar.hour), time: asOf, value })
      : t("beranda.hourly.aria_item", { hour: hourLabel(bar.hour), value });
    return bar.isPeak ? `${item} ${t("beranda.hourly.aria_peak")}` : item;
  };
  const ariaList = hourly.bars.map(barText).join(", ");
  const ariaLabel = t("beranda.hourly.aria", {
    time: asOf,
    list: ariaList,
    yesterday: formatRupiahJuta(hourly.yesterdayTotal),
  });
  const showFuture = desktop && hourly.futureHours.length > 0;
  const hours = [...hourly.bars.map((bar) => bar.hour), ...(showFuture ? hourly.futureHours : [])];
  const running = showFuture ? hourly.bars.findIndex((bar) => bar.isPartial) : -1;
  const topPx = running >= 0 ? CHIP_ROOM_PX : TOP_PX;

  return (
    <Card aria-labelledby="beranda-hourly-title">
      <CardContent className={cn(BERANDA.cardHead, "items-center")}>
        <CardTitle id="beranda-hourly-title" className={BERANDA.cardTitle}>
          {t("beranda.hourly.title")}
        </CardTitle>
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
      </CardContent>

      {hourly.scaleMax === 0 ? (
        <p className="mt-6 mb-4 text-body text-text-secondary">{t("beranda.hourly.empty")}</p>
      ) : (
        <div
          role="img"
          aria-label={ariaLabel}
          className="relative mt-3.5"
          style={{ height: topPx + PLOT_PX + CHART_AXIS_PX }}
        >
          <WhenVisible>
            <HourlyBars
              bars={hourly.bars}
              hours={hours}
              currentHour={hourly.currentHour}
              topPx={topPx}
              hourLabel={hourLabel}
              barText={barText}
            />
          </WhenVisible>
          {running >= 0 ? (
            <span
              className="absolute z-1 animate-in rounded-full bg-action-ink px-2.5 py-0.75 text-micro whitespace-nowrap text-on-ink tabular-nums duration-320 fade-in"
              style={{
                bottom: CHART_AXIS_PX + (hourly.bars[running].heightPct / 100) * PLOT_PX + CHIP_GAP_PX,
                ...(running / hours.length < CHIP_TURN
                  ? { left: `${(running / hours.length) * 100}%` }
                  : { right: `${(1 - (running + 1) / hours.length) * 100}%` }),
              }}
            >
              {t("beranda.hourly.partial_tip", {
                value: formatRupiahJuta(hourly.bars[running].revenue),
                time: asOf,
                yesterday: formatRupiahJuta(hourly.bars[running].yesterdayRevenue),
              })}
            </span>
          ) : null}
        </div>
      )}
    </Card>
  );
}

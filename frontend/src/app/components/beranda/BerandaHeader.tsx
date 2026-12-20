"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import type { greetingPeriod } from "@/app/lib/beranda-view";
import { cn } from "@/app/lib/utils";

interface BerandaHeaderProps {
  /** First name of the signed-in user; empty = greeting without a name. */
  name: string;
  /** Part of the day in WIB; null while the clock is not known yet (first render). */
  period: ReturnType<typeof greetingPeriod> | null;
  /** "Jumat, 18 Des"; null while the clock is not known yet (first render). */
  dateLabel: string | null;
  /** "14.30". */
  timeLabel: string | null;
  openBranches: { open: number; total: number } | null;
  showDemoChip: boolean;
  /** `/laporan` when the role may open it. */
  reportHref: string | null;
  /** A retry is running: show "Memuat" next to the tools. */
  refreshing: boolean;
}

/** Greeting and one facts line (SPEC 4.11): date in WIB, time, open branches. */
export function BerandaHeader({
  name,
  period,
  dateLabel,
  timeLabel,
  openBranches,
  showDemoChip,
  reportHref,
  refreshing,
}: BerandaHeaderProps) {
  const { t } = useTranslation();
  const facts = [
    dateLabel,
    timeLabel ? t("beranda.facts.time", { time: timeLabel }) : null,
    openBranches
      ? t(openBranches.total === 1 ? "beranda.facts.open_one" : "beranda.facts.open", {
          open: openBranches.open,
          total: openBranches.total,
        })
      : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <div className={BERANDA.header}>
      <div className="min-w-0">
        {period ? (
          <h1 className={BERANDA.greeting}>
            {t(`beranda.greeting.${period}`)}
            {name ? (
              <>
                , <span className={BERANDA.greetingName}>{name}</span>
              </>
            ) : null}
          </h1>
        ) : (
          <span aria-hidden="true" className={cn(BERANDA.skeletonBlock, "h-7 w-64")} />
        )}
        {facts.length > 0 ? (
          <p className={BERANDA.facts}>{facts.join(" · ")}</p>
        ) : (
          <span aria-hidden="true" className={cn(BERANDA.skeletonBlock, "mt-2 h-4 w-56")} />
        )}
      </div>
      <div className={BERANDA.headerTools}>
        {refreshing ? (
          <span role="status" className={BERANDA.refreshing}>
            <span aria-hidden="true" className={BERANDA.refreshingDot} />
            {t("beranda.refreshing")}
          </span>
        ) : null}
        {showDemoChip ? <span className={BERANDA.chip}>{t("beranda.demo_chip")}</span> : null}
        {reportHref ? (
          <Link href={reportHref} className={cn(BERANDA.outlineButton, "hidden text-body md:inline-flex")}>
            <Download className="size-4" aria-hidden="true" />
            {t("beranda.download")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

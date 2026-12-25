"use client";

import { Download } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import type { greetingPeriod } from "@/app/lib/beranda-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { RefreshingBadge } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";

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
  // On phones Laporan is one tap away in the bar below.
  const wide = useBreakpoint("md");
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
    <PageHead
      title={period ? `${t(`beranda.greeting.${period}`)}${name ? "," : ""}` : null}
      accent={name}
      facts={
        facts.length > 0 ? (
          <PageFacts>{facts.join(" · ")}</PageFacts>
        ) : (
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-56" />
        )
      }
      marks={
        refreshing || showDemoChip ? (
          <>
            {refreshing ? <RefreshingBadge>{t("beranda.refreshing")}</RefreshingBadge> : null}
            {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("beranda.demo_chip")}</Badge> : null}
          </>
        ) : null
      }
      more={reportHref && wide ? [{ label: t("beranda.download"), icon: Download, href: reportHref }] : undefined}
    />
  );
}

"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import type { greetingPeriod } from "@/app/lib/beranda-view";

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
          <RevealTitle
            text={`${t(`beranda.greeting.${period}`)}${name ? "," : ""}`}
            accent={name}
            className={BERANDA.greeting}
          />
        ) : (
          <Skeleton aria-hidden="true" className="h-7 w-64" />
        )}
        {facts.length > 0 ? (
          <p className={BERANDA.facts}>{facts.join(" · ")}</p>
        ) : (
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-56" />
        )}
      </div>
      <div className={BERANDA.headerTools}>
        {refreshing ? (
          <Badge role="status" className="gap-2 px-3 py-1.5 text-text-primary">
            <span aria-hidden="true" className="size-2 rounded-full bg-action-ink ring-3 ring-brand-lime" />
            {t("beranda.refreshing")}
          </Badge>
        ) : null}
        {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("beranda.demo_chip")}</Badge> : null}
        {reportHref ? (
          <Button asChild variant="outline" className="hidden text-body md:inline-flex">
            <Link href={reportHref}>
              <Download aria-hidden="true" />
              {t("beranda.download")}
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

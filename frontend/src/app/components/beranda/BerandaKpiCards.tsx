"use client";

import type { ReactNode } from "react";
import { Banknote, Package, Receipt, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CountUp } from "@/app/components/motion/CountUp";
import { Badge } from "@/app/components/ui/badge";
import { Card, CardContent } from "@/app/components/ui/card";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import type { BerandaView, KpiDelta, StaleMarks } from "@/app/lib/beranda-view";
import { formatNumber, formatPercentPoints, formatRupiah, formatRupiahKpi } from "@/app/lib/format";
import { MOTION_MS } from "@/app/lib/motion";
import { cn } from "@/app/lib/utils";

interface BerandaKpiCardsProps {
  kpis: BerandaView["kpis"];
  /**
   * Per source: when its refresh failed, "per 14.12" replaces that card's
   * comparison. Cards fed by a source that is still fresh keep theirs.
   */
  stale: StaleMarks;
}

type Tone = "neutral" | "danger" | "warning";

const ICON_TILE: Record<Tone, string> = {
  neutral: "bg-bg-muted text-action-ink",
  danger: "bg-danger-bg text-danger-text",
  warning: "bg-warning-bg text-warning-text",
};

function KpiCard({
  title,
  icon: Icon,
  tone,
  value,
  valueClassName,
  valueTitle,
  sub,
}: {
  title: string;
  icon: LucideIcon;
  tone: Tone;
  value: ReactNode;
  valueClassName?: string;
  /** Tooltip on the number (the signed split of the cash variance). */
  valueTitle?: string;
  sub: ReactNode;
}) {
  return (
    <Card className={BERANDA.kpi}>
      <CardContent className={BERANDA.kpiHead}>
        <h2 className={BERANDA.kpiTitle}>{title}</h2>
        <span aria-hidden="true" className={cn(BERANDA.kpiIcon, ICON_TILE[tone])}>
          <Icon className="size-3.5 md:size-4" strokeWidth={1.7} />
        </span>
      </CardContent>
      <Tip text={valueTitle}>
        <CardContent className={cn(BERANDA.kpiValue, valueClassName)}>
          {value}
        </CardContent>
      </Tip>
      {sub ? <CardContent className={BERANDA.kpiSub}>{sub}</CardContent> : null}
    </Card>
  );
}

/** Omzet, Transaksi, Selisih kas, Stok kritis (papan Beranda, SPEC 4.11). */
export function BerandaKpiCards({ kpis, stale }: BerandaKpiCardsProps) {
  const { t } = useTranslation();

  const deltaSub = (delta: KpiDelta, formatValue: (value: number) => string): ReactNode => {
    if (stale.sales) return t("beranda.kpi.as_of", { time: stale.sales });
    if (delta.kind === "empty") return t("beranda.kpi.no_sales");
    if (delta.kind === "yesterday") {
      return <Badge>{t("beranda.kpi.yesterday", { value: formatValue(delta.value) })}</Badge>;
    }
    const arrow = delta.direction === "up" ? "↗ " : delta.direction === "down" ? "↘ " : "";
    const label = formatPercentPoints(Math.abs(delta.percent), 1);
    return (
      <>
        <Badge variant={delta.direction === "up" ? "lime" : "muted"}>
          <span aria-hidden="true">{arrow}</span>
          {delta.direction !== "flat" ? (
            <span className="sr-only">{t(delta.direction === "up" ? "beranda.kpi.up" : "beranda.kpi.down")} </span>
          ) : null}
          {label}
        </Badge>
        {t("beranda.kpi.vs_yesterday")}
      </>
    );
  };

  const emptyValue = "text-text-secondary";
  /** The numbers count up once their card has appeared, from left to right. */
  const count = (index: number, value: number, format: (value: number) => string) => (
    <CountUp value={value} format={format} delay={MOTION_MS.base + (index + 1) * MOTION_MS.stagger} />
  );
  const { revenue, transactions, cash, stock } = kpis;

  /** Signed split behind the cash headline, for the tooltip and screen readers. */
  const cashSplit =
    cash?.kind === "closed" && cash.flagged > 0
      ? [
          cash.shortage > 0 ? t("beranda.kpi.cash_short", { value: formatRupiah(cash.shortage) }) : null,
          cash.overage > 0 ? t("beranda.kpi.cash_over", { value: formatRupiah(cash.overage) }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  const cashSub = (): string | null => {
    if (!cash || cash.kind === "unknown") return t("beranda.kpi.cash_unavailable");
    if (cash.kind === "none") return t("beranda.kpi.cash_none");
    if (cash.flagged === 0) {
      return t(cash.shifts === 1 ? "beranda.kpi.cash_clean_one_shift" : "beranda.kpi.cash_clean", { shifts: cash.shifts });
    }
    if (cash.flaggedBranches.length === 1) {
      return t(cash.shifts === 1 ? "beranda.kpi.cash_flagged_one_shift" : "beranda.kpi.cash_flagged_one", {
        flagged: cash.flagged,
        shifts: cash.shifts,
        branch: cash.flaggedBranches[0],
      });
    }
    return t("beranda.kpi.cash_flagged_many", {
      flagged: cash.flagged,
      shifts: cash.shifts,
      branches: cash.flaggedBranches.length,
    });
  };

  /** Old numbers ("per 14.12") or a cut-off shift list ("data kas belum lengkap"). */
  const cashMark = (): string | null => {
    if (stale.cash) return t("beranda.kpi.as_of", { time: stale.cash });
    if (cash && (cash.kind === "closed" || cash.kind === "none") && !cash.complete) return t("beranda.kpi.cash_partial");
    return null;
  };

  const joinSub = (parts: (string | null)[]) => {
    const shown = parts.filter((part): part is string => Boolean(part));
    return shown.length > 0 ? shown.join(" · ") : null;
  };

  return (
    <div className={BERANDA.kpiGrid}>
      <KpiCard
        title={t("beranda.kpi.revenue")}
        icon={Wallet}
        tone="neutral"
        value={count(0, revenue.value, formatRupiahKpi)}
        valueClassName={revenue.delta.kind === "empty" ? emptyValue : undefined}
        sub={deltaSub(revenue.delta, formatRupiahKpi)}
      />
      <KpiCard
        title={t("beranda.kpi.transactions")}
        icon={Receipt}
        tone="neutral"
        value={count(1, transactions.value, (value) => formatNumber(value))}
        valueClassName={transactions.delta.kind === "empty" ? emptyValue : undefined}
        sub={deltaSub(transactions.delta, (value) => formatNumber(value))}
      />
      {cash ? (
        <KpiCard
          title={t("beranda.kpi.cash")}
          icon={Banknote}
          tone={cash.kind === "closed" && cash.flagged > 0 ? "danger" : "neutral"}
          value={
            cash.kind === "closed" ? (
              <>
                {count(2, cash.total, (value) => formatRupiah(value))}
                {cashSplit ? <span className="sr-only"> ({cashSplit})</span> : null}
              </>
            ) : (
              "—"
            )
          }
          valueTitle={cashSplit ?? undefined}
          valueClassName={
            cash.kind !== "closed" ? emptyValue : cash.flagged > 0 ? "text-danger-text" : undefined
          }
          sub={joinSub([cashSub(), cashMark()])}
        />
      ) : null}
      {stock ? (
        <KpiCard
          title={t("beranda.kpi.stock")}
          icon={Package}
          tone={stock.kind === "count" && stock.total > 0 ? "warning" : "neutral"}
          value={
            stock.kind === "count" ? (
              <>
                {count(cash ? 3 : 2, stock.total, (value) => formatNumber(value))}{" "}
                <span className={BERANDA.kpiUnit}>
                  {t(stock.total === 1 ? "beranda.kpi.stock_unit_one" : "beranda.kpi.stock_unit")}
                </span>
              </>
            ) : (
              "—"
            )
          }
          valueClassName={
            stock.kind !== "count" ? emptyValue : stock.total > 0 ? "text-warning-text" : undefined
          }
          sub={joinSub([
            stock.kind === "count"
              ? t("beranda.kpi.stock_detail", {
                  out: formatNumber(stock.outOfStock),
                  critical: formatNumber(stock.critical),
                })
              : stock.kind === "empty"
                ? t("beranda.kpi.stock_empty")
                : t("beranda.kpi.stock_unavailable"),
            stale.stock ? t("beranda.kpi.as_of", { time: stale.stock }) : null,
          ])}
        />
      ) : null}
    </div>
  );
}

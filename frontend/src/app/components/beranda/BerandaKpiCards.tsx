"use client";

import type { ReactNode } from "react";
import { Banknote, Package, Receipt, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import type { BerandaView, KpiDelta, StaleMarks } from "@/app/lib/beranda-view";
import { formatNumber, formatPercentPoints, formatRupiah, formatRupiahKpi } from "@/app/lib/format";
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
    <section className={BERANDA.kpi}>
      <div className={BERANDA.kpiHead}>
        <h2 className={BERANDA.kpiTitle}>{title}</h2>
        <span aria-hidden="true" className={cn(BERANDA.kpiIcon, ICON_TILE[tone])}>
          <Icon className="size-3.5 md:size-4" strokeWidth={1.7} />
        </span>
      </div>
      <p title={valueTitle} className={cn(BERANDA.kpiValue, valueClassName)}>
        {value}
      </p>
      {sub ? <p className={BERANDA.kpiSub}>{sub}</p> : null}
    </section>
  );
}

/** Omzet, Transaksi, Selisih kas, Stok kritis (papan Beranda, SPEC 4.11). */
export function BerandaKpiCards({ kpis, stale }: BerandaKpiCardsProps) {
  const { t } = useTranslation();

  const deltaSub = (delta: KpiDelta, formatValue: (value: number) => string): ReactNode => {
    if (stale.sales) return t("beranda.kpi.as_of", { time: stale.sales });
    if (delta.kind === "empty") return t("beranda.kpi.no_sales");
    if (delta.kind === "yesterday") {
      return <span className={BERANDA.deltaMuted}>{t("beranda.kpi.yesterday", { value: formatValue(delta.value) })}</span>;
    }
    const arrow = delta.direction === "up" ? "↗ " : delta.direction === "down" ? "↘ " : "";
    const label = formatPercentPoints(Math.abs(delta.percent), 1);
    return (
      <>
        <span className={delta.direction === "up" ? BERANDA.deltaUp : BERANDA.deltaMuted}>
          <span aria-hidden="true">{arrow}</span>
          {delta.direction !== "flat" ? (
            <span className="sr-only">{t(delta.direction === "up" ? "beranda.kpi.up" : "beranda.kpi.down")} </span>
          ) : null}
          {label}
        </span>
        {t("beranda.kpi.vs_yesterday")}
      </>
    );
  };

  const emptyValue = "text-text-secondary";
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
        value={formatRupiahKpi(revenue.value)}
        valueClassName={revenue.delta.kind === "empty" ? emptyValue : undefined}
        sub={deltaSub(revenue.delta, formatRupiahKpi)}
      />
      <KpiCard
        title={t("beranda.kpi.transactions")}
        icon={Receipt}
        tone="neutral"
        value={formatNumber(transactions.value)}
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
                {formatRupiah(cash.total)}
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
                {formatNumber(stock.total)}{" "}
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

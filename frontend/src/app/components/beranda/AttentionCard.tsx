"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Check, Clock, ListTodo, TrendingDown, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { RevealRow } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { useTranslation } from "@/app/i18n";
import {
  formatClock,
  splitMinutes,
  type AttentionAction,
  type AttentionMissing,
  type AttentionRow,
  type AttentionView,
  type SetupStep,
} from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah, formatRupiahJuta, signedList } from "@/app/lib/format";
import { cn } from "@/app/lib/utils";

interface AttentionCardProps {
  attention: AttentionView;
  lang: "ID" | "EN";
}

/** What is missing when the list cannot say "nothing needs attention". */
const MISSING_NOTE: Record<AttentionMissing, string> = {
  cash: "beranda.attention.missing_cash",
  cashPartial: "beranda.attention.missing_cash_partial",
  branches: "beranda.attention.missing_branches",
  queue: "beranda.attention.missing_queue",
};

const ROW_ICON: Record<AttentionRow["kind"], { icon: LucideIcon; tile: string }> = {
  cash: { icon: Wallet, tile: "bg-danger-bg text-danger-text" },
  quiet: { icon: Clock, tile: "bg-danger-bg text-danger-text" },
  late: { icon: ListTodo, tile: "bg-danger-bg text-danger-text" },
  low: { icon: TrendingDown, tile: "bg-warning-bg text-warning-text" },
};

function ActionButton({ action, label, ariaLabel }: { action: AttentionAction; label: string; ariaLabel: string }) {
  return (
    <Button asChild variant="outline">
      {action.kind === "tel" ? (
        <a href={action.href} aria-label={ariaLabel}>
          {label}
        </a>
      ) : (
        <Link href={action.href} aria-label={ariaLabel}>
          {label}
        </Link>
      )}
    </Button>
  );
}

function ItemLayout({
  icon,
  title,
  detail,
  action,
}: {
  icon: ReactNode;
  title: ReactNode;
  detail: ReactNode;
  action?: ReactNode;
}) {
  return (
    <RevealRow className="flex min-h-11 items-center gap-3 border-b border-border-divider py-2.5 last:border-b-0">
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium">{title}</span>
        <span className="block text-small text-text-secondary tabular-nums">{detail}</span>
      </span>
      {action}
    </RevealRow>
  );
}

/**
 * "Perlu ditangani" (SPEC 4.11): only problems backed by real data, each with
 * one action. A store with no transaction ever sees setup steps; a store
 * without recent sales, or with a source that failed, gets a short readable
 * note. Neither ever reads as an all-clear.
 */
export function AttentionCard({ attention, lang }: AttentionCardProps) {
  const { t } = useTranslation();

  const duration = (minutes: number) => {
    const parts = splitMinutes(minutes);
    return parts.hours > 0
      ? t("beranda.duration.hours_minutes", parts)
      : t("beranda.duration.minutes", { minutes: parts.minutes });
  };

  const rowContent = (row: AttentionRow) => {
    switch (row.kind) {
      case "cash":
        return {
          title: t("beranda.attention.cash", { branch: row.branch }),
          detail: t("beranda.attention.cash_sub", {
            difference: [
              ...(row.difference !== 0 ? [formatRupiah(row.difference, { signed: true })] : []),
              ...(row.before.length > 0 ? [t("beranda.attention.cash_before", { amount: signedList(row.before) })] : []),
            ].join(", "),
            time: formatClock(row.closedAtMinutes, lang),
          }),
          label: t("beranda.attention.cash_action"),
          aria: t("beranda.attention.cash_aria", { branch: row.branch }),
        };
      case "quiet":
        return {
          title: t("beranda.attention.quiet", { branch: row.branch }),
          detail:
            row.lastSaleMinutes == null
              ? t("beranda.attention.quiet_sub_none", { duration: duration(row.idleMinutes) })
              : t("beranda.attention.quiet_sub", {
                  time: formatClock(row.lastSaleMinutes, lang),
                  duration: duration(row.idleMinutes),
                }),
          label: t(row.action.kind === "tel" ? "beranda.attention.quiet_call" : "beranda.attention.quiet_view"),
          aria: t(row.action.kind === "tel" ? "beranda.attention.quiet_call_aria" : "beranda.attention.quiet_view_aria", {
            branch: row.branch,
          }),
        };
      case "late":
        return {
          title: t("beranda.attention.late", { branch: row.branch }),
          detail:
            t("beranda.attention.late_sub", { code: row.code, customer: row.customer, duration: duration(row.minutes) }) +
            (row.others > 0 ? ` · ${t("beranda.attention.late_others", { count: row.others })}` : ""),
          label: t("beranda.attention.late_action"),
          aria: t("beranda.attention.late_aria", { branch: row.branch }),
        };
      case "low":
        return {
          title: t("beranda.attention.low", { branch: row.branch }),
          detail: t("beranda.attention.low_sub", {
            revenue: formatRupiahJuta(row.revenue),
            usual: formatRupiahJuta(row.usual),
          }),
          label: t("beranda.attention.low_action"),
          aria: t("beranda.attention.low_aria", { branch: row.branch }),
        };
    }
  };

  const stepContent = (step: SetupStep) => {
    switch (step.id) {
      case "branch":
        return {
          title: t(step.done ? "beranda.setup.branch" : "beranda.setup.branch_todo"),
          detail:
            step.name != null && step.storeNbr != null
              ? t("beranda.setup.branch_detail", { name: step.name, nbr: step.storeNbr })
              : "",
          label: t("beranda.setup.branch_action"),
        };
      case "products":
        return {
          title: t("beranda.setup.products"),
          detail:
            step.count != null
              ? t(step.count === 1 ? "beranda.setup.products_detail_one" : "beranda.setup.products_detail", {
                  count: formatNumber(step.count),
                })
              : "",
          label: t("beranda.setup.products_action"),
        };
      case "sale":
        return {
          title: t("beranda.setup.sale"),
          detail: t("beranda.setup.sale_detail"),
          label: t("beranda.setup.sale_action"),
        };
    }
  };

  const isSetup = attention.kind === "setup";

  return (
    <Card aria-labelledby="beranda-attention-title" className="pb-1.5 sm:pb-2">
      <CardContent>
        <CardTitle id="beranda-attention-title">
          {t(isSetup ? "beranda.setup.title" : "beranda.attention.title")}
        </CardTitle>
      </CardContent>

      {attention.kind === "rows" ? (
        <ul className="mt-1.5">
          {attention.rows.map((row) => {
            const content = rowContent(row);
            const { icon: Icon, tile } = ROW_ICON[row.kind];
            return (
              <ItemLayout
                key={row.id}
                icon={
                  <span aria-hidden="true" className={cn("hidden size-9 shrink-0 items-center justify-center rounded-xl md:flex", tile)}>
                    <Icon className="size-4.5" strokeWidth={1.7} />
                  </span>
                }
                title={content.title}
                detail={content.detail}
                action={<ActionButton action={row.action} label={content.label} ariaLabel={content.aria} />}
              />
            );
          })}
        </ul>
      ) : null}

      {attention.kind === "setup" ? (
        <ul className="mt-1.5">
          {attention.steps.map((step) => {
            const content = stepContent(step);
            return (
              <ItemLayout
                key={step.id}
                icon={
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full",
                      step.done ? "bg-brand-lime text-on-lime" : "border-[1.5px] border-dashed border-border-input",
                    )}
                  >
                    {step.done ? <Check className="size-3.5" strokeWidth={2.2} /> : null}
                  </span>
                }
                title={
                  <>
                    {step.done ? <span className="sr-only">{t("beranda.setup.done")} </span> : null}
                    {content.title}
                  </>
                }
                detail={content.detail}
                action={
                  !step.done && step.href ? (
                    <Button asChild variant="outline">
                      <Link href={step.href}>{content.label}</Link>
                    </Button>
                  ) : undefined
                }
              />
            );
          })}
        </ul>
      ) : null}

      {attention.kind === "clear" ? <p className="mt-3 mb-3 text-body text-text-secondary">{t("beranda.attention.clear")}</p> : null}

      {attention.kind === "noRecentSales" ? (
        <p className="mt-3 mb-3 text-body text-text-secondary">{t("beranda.attention.no_recent")}</p>
      ) : null}

      {attention.kind === "unknown" ? (
        <ul className="mt-3 mb-3 flex flex-col gap-1.5 text-body text-text-secondary">
          {attention.missing.map((source) => (
            <li key={source} className="flex gap-2">
              <span aria-hidden="true">—</span>
              {t(MISSING_NOTE[source])}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { RevealItem, RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { DataTable, type DataColumn, type SortedHeader } from "@/app/components/ui/data-table";
import { Item, ItemActions, ItemContent, ItemDescription } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import type { Forecast, ForecastDriver } from "@/app/lib/ai-client";
import { AI } from "@/app/lib/ai-ui";
import {
  driverText,
  familyKey,
  forecastKey,
  formatAmount,
  formatChange,
  formatEffect,
  trendOf,
  weekdayName,
} from "@/app/lib/ai-view";
import { cn } from "@/app/lib/utils";

/** The sentence of one factor in the chosen language. */
export function useDriverText(horizon: number) {
  const { t, lang } = useTranslation();
  return (driver: ForecastDriver) => {
    const { key, params, weekday } = driverText(driver, horizon);
    return t(key, weekday === undefined ? params : { day: weekdayName(weekday, lang) });
  };
}

export function ChangeTag({ item }: { item: Forecast }) {
  const { t } = useTranslation();
  const trend = trendOf(item);
  const quiet = "bg-transparent text-text-secondary";
  if (item.change === null) return <Badge className={quiet}>{t("ai.too_few")}</Badge>;
  // Up or down is neither good nor bad here, so only the arrow and the sign differ.
  return (
    <Badge variant={trend === "up" ? "lime" : "muted"} className={cn(trend === "flat" && quiet)}>
      {trend === "up" ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : null}
      {trend === "down" ? <ArrowDownRight className="size-3.5" aria-hidden="true" /> : null}
      {formatChange(item.change)}
    </Badge>
  );
}

const amountBefore = (item: Forecast) => (item.previous === null ? "—" : formatAmount(item.previous));

/**
 * The columns from 768 px; without a click the largest change comes first, in the order of the server.
 * `compact`: the detail panel is open beside the table and shows the period before.
 */
export function useForecastColumns(horizon: number, showBranch: boolean, compact: boolean): DataColumn<Forecast>[] {
  const { t } = useTranslation();
  const reason = useDriverText(horizon);
  const family = (item: Forecast) => t(familyKey(item.family));
  return [
    { id: "family", title: t("ai.col.family"), sortBy: family, cell: family },
    { id: "branch", title: t("ai.col.branch"), sortBy: (item) => item.branch_name, cell: (item) => item.branch_name, hidden: !showBranch },
    {
      id: "previous",
      title: t("ai.col.previous", { count: horizon }),
      numeric: true,
      sortBy: (item) => item.previous ?? undefined,
      hidden: compact,
      cell: amountBefore,
    },
    {
      id: "forecast",
      title: t("ai.col.forecast"),
      numeric: true,
      sortBy: (item) => item.total,
      cell: (item) => <span className={AI.strong}>{formatAmount(item.total)}</span>,
    },
    {
      id: "change",
      title: t("ai.col.change"),
      numeric: true,
      sortBy: (item) => item.change ?? undefined,
      cell: (item) => <ChangeTag item={item} />,
    },
    {
      id: "reason",
      title: t("ai.col.reason"),
      cell: ({ drivers: [first] }) => (first ? `${reason(first)} (${formatEffect(first.effect)})` : "—"),
    },
  ];
}

interface ForecastRowsProps {
  headers: SortedHeader<Forecast>[];
  items: Forecast[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onSort: () => void;
  /** False while the page shows one branch. */
  showBranch: boolean;
  compact: boolean;
}

/** Table from 768 px, one list row per group on phones. */
export function ForecastRows({ headers, items, selectedKey, onSelect, onSort, showBranch, compact }: ForecastRowsProps) {
  const { t } = useTranslation();

  return (
    <>
      <RevealItem className="hidden md:block">
        <DataTable
          label={t("ai.title")}
          headers={headers}
          rows={items}
          rowKey={forecastKey}
          selectedKey={selectedKey}
          onSelect={onSelect}
          onSort={onSort}
          className={compact ? undefined : "min-w-150"}
        />
      </RevealItem>

      <ul className={cn(AI.list, "md:hidden")}>
        {items.map((item) => {
          const key = forecastKey(item);
          return (
            <RevealRow key={key}>
              <Item asChild className="items-start">
                <button type="button" aria-pressed={key === selectedKey} onClick={() => onSelect(key)}>
                  <ItemContent>
                    {t(familyKey(item.family))}
                    <ItemDescription>
                      {showBranch ? `${item.branch_name} · ` : ""}
                      {t("ai.previous", { amount: amountBefore(item) })}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="gap-1">
                    <span className={AI.strong}>{formatAmount(item.total)}</span>
                    <ChangeTag item={item} />
                  </ItemActions>
                </button>
              </Item>
            </RevealRow>
          );
        })}
      </ul>
    </>
  );
}

"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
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
  if (item.change === null) return <span className={AI.change.flat}>{t("ai.too_few")}</span>;
  return (
    <span className={AI.change[trend]}>
      {trend === "up" ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : null}
      {trend === "down" ? <ArrowDownRight className="size-3.5" aria-hidden="true" /> : null}
      {formatChange(item.change)}
    </span>
  );
}

interface ForecastRowsProps {
  items: readonly Forecast[];
  horizon: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** False while the page shows one branch. */
  showBranch: boolean;
}

/** Table from 768 px, one list row per group on phones; the largest change first, in the order of the server. */
export function ForecastRows({ items, horizon, selectedKey, onSelect, showBranch }: ForecastRowsProps) {
  const { t } = useTranslation();
  const reason = useDriverText(horizon);
  const previous = (item: Forecast) => (item.previous === null ? "—" : formatAmount(item.previous));

  return (
    <>
      <div className={cn(AI.scroller, "hidden md:block")}>
        <table className={AI.table}>
          <thead>
            <tr>
              <th scope="col" className={AI.th}>{t("ai.col.family")}</th>
              {showBranch ? <th scope="col" className={AI.th}>{t("ai.col.branch")}</th> : null}
              <th scope="col" className={cn(AI.th, AI.thEnd)}>{t("ai.col.previous", { count: horizon })}</th>
              <th scope="col" className={cn(AI.th, AI.thEnd)}>{t("ai.col.forecast")}</th>
              <th scope="col" className={cn(AI.th, AI.thEnd)}>{t("ai.col.change")}</th>
              <th scope="col" className={AI.th}>{t("ai.col.reason")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => {
              const key = forecastKey(item);
              const selected = key === selectedKey;
              const cell = cn(AI.td, selected && AI.cellSelected);
              const [first] = item.drivers;
              return (
                <tr
                  key={key}
                  onClick={() => onSelect(key)}
                  className={cn(AI.row, index === items.length - 1 && AI.lastRow)}
                >
                  <td className={cell}>
                    <button type="button" aria-pressed={selected} className={AI.rowButton}>
                      {t(familyKey(item.family))}
                    </button>
                  </td>
                  {showBranch ? <td className={cell}>{item.branch_name}</td> : null}
                  <td className={cn(cell, AI.number)}>{previous(item)}</td>
                  <td className={cn(cell, AI.number, AI.strong)}>{formatAmount(item.total)}</td>
                  <td className={cn(cell, AI.number)}>
                    <ChangeTag item={item} />
                  </td>
                  <td className={cell}>
                    {first ? `${reason(first)} (${formatEffect(first.effect)})` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className={cn(AI.list, "md:hidden")}>
        {items.map((item) => {
          const key = forecastKey(item);
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={key === selectedKey}
                onClick={() => onSelect(key)}
                className={cn(AI.listItem, "items-start", key === selectedKey && AI.listItemSelected)}
              >
                <span className={AI.listText}>
                  {t(familyKey(item.family))}
                  <span className={AI.meta}>
                    {showBranch ? `${item.branch_name} · ` : ""}
                    {t("ai.previous", { amount: previous(item) })}
                  </span>
                </span>
                <span className={AI.listEnd}>
                  <span className={AI.strong}>{formatAmount(item.total)}</span>
                  <ChangeTag item={item} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

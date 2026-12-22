"use client";

import { Plus } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { summarizePetty, type PettyRow } from "@/app/lib/shift-kas-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { branchLabel, shortDate } from "./shift-text";

interface PettySectionProps {
  titleId: string;
  day: string;
  isToday: boolean;
  /** null while loading: no zeros. */
  rows: PettyRow[] | null;
  /** null when nothing can be recorded: another day, no open shift, or sample data. */
  onRecord: (() => void) | null;
}

/** "Kas kecil hari ini" (board, under the shifts): what left and entered the drawers that day. */
export function PettySection({ titleId, day, isToday, rows, onRecord }: PettySectionProps) {
  const { t, lang } = useTranslation();
  const summary = rows ? summarizePetty(rows) : null;
  const facts =
    summary && summary.count > 0
      ? [
          t("shiftkas.petty.count", { count: formatNumber(summary.count) }),
          summary.expense > 0 ? t("shiftkas.petty.out", { amount: formatRupiah(summary.expense) }) : null,
          summary.income > 0 ? t("shiftkas.petty.in", { amount: formatRupiah(summary.income) }) : null,
        ]
          .filter((part): part is string => part != null)
          .join(" · ")
      : null;
  const amount = (row: PettyRow) => formatRupiah(row.amount, { signed: row.amount > 0 });
  const branch = (row: PettyRow) => branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
  const by = (row: PettyRow) => row.by ?? t("shiftkas.petty.by_unknown");

  return (
    <section aria-labelledby={titleId} className={cn(GERAK.card, "mt-4")}>
      <div className={GERAK.sectionHead}>
        <div className="min-w-0">
          <h2 id={titleId} className={GERAK.sectionTitle}>
            {isToday ? t("shiftkas.petty.title_today") : t("shiftkas.petty.title_day", { date: shortDate(day, lang) })}
          </h2>
          {facts ? <p className={GERAK.sectionFacts}>{facts}</p> : null}
        </div>
        {onRecord ? (
          <button type="button" onClick={onRecord} className={GERAK.outlineButton}>
            <Plus className={SIZE.iconSm} aria-hidden="true" />
            {t("shiftkas.petty.add")}
          </button>
        ) : null}
      </div>

      {rows == null ? (
        <div role="status" aria-label={t("shiftkas.petty.loading")} className="px-2 py-2">
          <span aria-hidden="true" className={cn(GERAK.skeletonBlock, "block h-8 w-full")} />
        </div>
      ) : rows.length === 0 ? (
        <p className={GERAK.sectionEmpty}>
          {isToday ? t("shiftkas.petty.empty_today") : t("shiftkas.petty.empty_day")}
          {isToday && !onRecord ? ` ${t("shiftkas.petty.needs_shift")}` : null}
        </p>
      ) : (
        <>
          <div className="hidden md:block">
            <div className={GERAK.scroller}>
              <table className={GERAK.table} aria-labelledby={titleId}>
                <thead>
                  <tr>
                    <th scope="col" className={GERAK.th}>
                      {t("shiftkas.table.time")}
                    </th>
                    <th scope="col" className={GERAK.th}>
                      {t("shiftkas.petty.purpose")}
                    </th>
                    <th scope="col" className={GERAK.th}>
                      {t("shiftkas.table.branch")}
                    </th>
                    <th scope="col" className={GERAK.th}>
                      {t("shiftkas.petty.by")}
                    </th>
                    <th scope="col" className={cn(GERAK.th, GERAK.thMoney)}>
                      {t("shiftkas.petty.amount")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.id} className={cn(index === rows.length - 1 && GERAK.lastRow)}>
                      <td className={cn(GERAK.td, GERAK.time)}>{formatClock(row.minutes, lang)}</td>
                      <th scope="row" className={cn(GERAK.td, "text-left font-normal break-words")}>
                        {row.description}
                      </th>
                      <td className={GERAK.td}>{branch(row)}</td>
                      <td className={GERAK.td}>{by(row)}</td>
                      <td className={cn(GERAK.td, GERAK.money)}>{amount(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <ul aria-labelledby={titleId} className={cn(GERAK.list, "md:hidden")}>
            {rows.map((row) => (
              <li key={row.id} className={GERAK.listRow}>
                <span className={GERAK.listTime}>{formatClock(row.minutes, lang)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body break-words">{row.description}</span>
                  <span className={GERAK.note}>{`${branch(row)} · ${by(row)}`}</span>
                </span>
                <span className={cn(GERAK.listEnd, "whitespace-nowrap")}>{amount(row)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

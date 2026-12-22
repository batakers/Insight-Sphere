"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { ShiftRow } from "@/app/lib/shift-kas-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "./shift-text";

interface ShiftDetailProps {
  row: ShiftRow;
  /** The WIB day on screen: a step on another day says its date. */
  day: string;
  onClose: () => void;
  /** Inside the sheet the heading is the dialog's title. */
  inDialog: boolean;
  titleId: string;
}

/** One shift: who and where, its two steps, and how the drawer adds up. */
export function ShiftDetail({ row, day, onClose, inDialog, titleId }: ShiftDetailProps) {
  const { t, lang } = useTranslation();
  const at = (stepDay: string, minutes: number) => {
    const clock = formatClock(minutes, lang);
    return stepDay === day ? clock : `${shortDate(stepDay, lang)}, ${clock}`;
  };
  const difference = row.difference;

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={SHIFT_KAS.panelTitle}>
      {cashierLabel(t, row)}
    </h2>
  );

  return (
    <>
      <div className={SHIFT_KAS.panelHead}>
        <div className={SHIFT_KAS.identity}>
          <span aria-hidden="true" className={SHIFT_KAS.avatarLg}>
            {row.initial}
          </span>
          <div className="min-w-0">
            {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
            <p className={SHIFT_KAS.panelMeta}>{branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })}</p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label={t("shiftkas.panel.close")} className={SHIFT_KAS.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      <div className={SHIFT_KAS.chips}>
        <span className={cn(SHIFT_KAS.chipBase, row.open ? SHIFT_KAS.chipGood : SHIFT_KAS.chipPlain)}>
          {row.open ? t("shiftkas.status.open") : t("shiftkas.status.closed")}
        </span>
        {difference != null && difference !== 0 ? (
          <span className={cn(SHIFT_KAS.chipBase, SHIFT_KAS.chipBad)}>
            {difference < 0 ? t("shiftkas.panel.short") : t("shiftkas.panel.over")}
          </span>
        ) : null}
        {difference === 0 ? (
          <span className={cn(SHIFT_KAS.chipBase, SHIFT_KAS.chipGood)}>{t("shiftkas.panel.match")}</span>
        ) : null}
      </div>

      <ol aria-label={t("shiftkas.panel.steps")} className={SHIFT_KAS.timeline}>
        <li className={SHIFT_KAS.step}>
          <span aria-hidden="true" className={SHIFT_KAS.stepLine} />
          <span aria-hidden="true" className={SHIFT_KAS.stepDot} />
          <div className="min-w-0 flex-1">
            <div className={SHIFT_KAS.stepHead}>
              <span>{t("shiftkas.panel.opened")}</span>
              <span className={SHIFT_KAS.stepTime}>{at(row.startDay, row.startMinutes)}</span>
            </div>
            <span className={SHIFT_KAS.stepDetail}>
              {t("shiftkas.panel.opened_with", { amount: formatRupiah(row.opening) })}
            </span>
          </div>
        </li>
        <li className={SHIFT_KAS.step}>
          <span aria-hidden="true" className={row.open ? SHIFT_KAS.stepDotNow : SHIFT_KAS.stepDot} />
          <div className="min-w-0 flex-1">
            <div className={SHIFT_KAS.stepHead}>
              <span>{row.open ? t("shiftkas.panel.running") : t("shiftkas.panel.closed")}</span>
              {row.endDay != null && row.endMinutes != null ? (
                <span className={SHIFT_KAS.stepTime}>{at(row.endDay, row.endMinutes)}</span>
              ) : null}
            </div>
            <span className={SHIFT_KAS.stepDetail}>
              {row.open
                ? t("shiftkas.panel.running_help")
                : row.counted != null
                  ? t("shiftkas.panel.closed_with", { amount: formatRupiah(row.counted) })
                  : null}
            </span>
          </div>
        </li>
      </ol>

      <dl aria-label={t("shiftkas.panel.sums")} className={SHIFT_KAS.sums}>
        <div className={SHIFT_KAS.sumRow}>
          <dt className={SHIFT_KAS.sumLabel}>{t("shiftkas.panel.opening")}</dt>
          <dd className={SHIFT_KAS.sumValue}>{formatRupiah(row.opening)}</dd>
        </div>
        {row.movement != null ? (
          <div className={SHIFT_KAS.sumRow}>
            <dt className={SHIFT_KAS.sumLabel}>{t("shiftkas.panel.movement")}</dt>
            <dd className={SHIFT_KAS.sumValue}>{formatRupiah(row.movement, { signed: row.movement > 0 })}</dd>
          </div>
        ) : null}
        {row.expected != null ? (
          <div className={cn(SHIFT_KAS.sumRow, SHIFT_KAS.sumTotal)}>
            <dt>{t("shiftkas.panel.expected")}</dt>
            <dd className={SHIFT_KAS.sumValue}>{formatRupiah(row.expected)}</dd>
          </div>
        ) : null}
        {row.counted != null ? (
          <div className={SHIFT_KAS.sumRow}>
            <dt className={SHIFT_KAS.sumLabel}>{t("shiftkas.panel.counted")}</dt>
            <dd className={SHIFT_KAS.sumValue}>{formatRupiah(row.counted)}</dd>
          </div>
        ) : null}
        {difference != null ? (
          <div className={cn(SHIFT_KAS.sumRow, SHIFT_KAS.sumTotal)}>
            <dt>{t("shiftkas.panel.difference")}</dt>
            <dd className={cn(SHIFT_KAS.difference, difference !== 0 && SHIFT_KAS.dangerText)}>
              {formatRupiah(difference, { signed: difference > 0 })}
            </dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}

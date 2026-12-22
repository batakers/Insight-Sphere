"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { moneyLines, type ShiftFailure } from "@/app/lib/shift-cash";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { PettyRow, ShiftRow } from "@/app/lib/shift-kas-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "./shift-text";

export interface ShiftDetailData {
  row: ShiftRow;
  /** Petty cash of this shift, oldest first; null while loading. */
  petty: PettyRow[] | null;
  /** The WIB day on screen: a step on another day says its date. */
  day: string;
  onClose: () => void;
  /** Marks the shift as checked; null when this account or this shift cannot. */
  onCheck: (() => Promise<ShiftFailure | null>) | null;
  /** Opens "Tutup shift"; null for a closed shift. */
  onCloseShift: (() => void) | null;
  /** Riwayat transaksi of this shift ("Transaksi shift ini"); null for sample data. */
  salesHref: string | null;
}

interface ShiftDetailProps extends ShiftDetailData {
  /** Inside the sheet the heading is the dialog's title. */
  inDialog: boolean;
  titleId: string;
}

/** One shift: who and where, what happened in order, and how the drawer adds up. */
export function ShiftDetail({
  row,
  petty,
  day,
  onClose,
  onCheck,
  onCloseShift,
  salesHref,
  inDialog,
  titleId,
}: ShiftDetailProps) {
  const { t, lang } = useTranslation();
  const at = (stepDay: string, minutes: number) => {
    const clock = formatClock(minutes, lang);
    return stepDay === day ? clock : `${shortDate(stepDay, lang)}, ${clock}`;
  };
  const signed = (amount: number) => formatRupiah(amount, { signed: amount > 0 });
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
        <Step
          title={t("shiftkas.panel.opened")}
          time={at(row.startDay, row.startMinutes)}
          detail={t("shiftkas.panel.opened_with", { amount: formatRupiah(row.opening) })}
        />
        {petty?.map((entry) => (
          <Step
            key={entry.id}
            title={t(entry.amount < 0 ? "shiftkas.panel.petty_out" : "shiftkas.panel.petty_in")}
            time={at(entry.day, entry.minutes)}
            detail={`${entry.description} · ${signed(entry.amount)}`}
          />
        ))}
        {row.open ? (
          <Step
            last
            current
            title={row.countPending ? t("shiftkas.panel.counted_open") : t("shiftkas.panel.running")}
            detail={
              row.countPending
                ? t("shiftkas.panel.counted_help")
                : row.expected == null
                  ? t("shiftkas.panel.running_help")
                  : null
            }
          />
        ) : (
          <>
            <Step
              title={t("shiftkas.panel.closed")}
              time={row.endDay != null && row.endMinutes != null ? at(row.endDay, row.endMinutes) : null}
              detail={row.counted != null ? t("shiftkas.panel.closed_with", { amount: formatRupiah(row.counted) }) : null}
            />
            {row.check ? (
              <Step
                last
                title={t("shiftkas.status.checked")}
                time={at(row.check.day, row.check.minutes)}
                detail={row.check.by ? t("shiftkas.panel.checked_by", { name: row.check.by }) : null}
              />
            ) : (
              <Step last current title={t("shiftkas.panel.waiting")} detail={t("shiftkas.panel.waiting_help")} />
            )}
          </>
        )}
      </ol>

      <div className={SHIFT_KAS.sums}>
        <dl aria-label={t("shiftkas.panel.sums")} className={SHIFT_KAS.sumList}>
          {moneyLines(row.money).map((line) => (
            <div key={line.key} className={SHIFT_KAS.sumRow}>
              <dt className={SHIFT_KAS.sumLabel}>{t(`shift.line.${line.key}`)}</dt>
              <dd className={SHIFT_KAS.sumValue}>{formatRupiah(line.amount)}</dd>
            </div>
          ))}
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
              <dd className={cn(SHIFT_KAS.difference, difference !== 0 && SHIFT_KAS.dangerText)}>{signed(difference)}</dd>
            </div>
          ) : null}
        </dl>
        {row.qris != null ? (
          <p className={SHIFT_KAS.boxHelp}>{t("shift.close.qris", { amount: formatRupiah(row.qris) })}</p>
        ) : null}
      </div>

      {row.note ? (
        <div className={SHIFT_KAS.box}>
          <p className={SHIFT_KAS.boxLabel}>
            {row.cashier ? t("shiftkas.panel.note_by", { name: row.cashier }) : t("shiftkas.panel.note")}
          </p>
          <p className={SHIFT_KAS.boxValue}>{row.note}</p>
        </div>
      ) : null}
      {row.recount ? (
        <p className={cn(SHIFT_KAS.boxHelp, "px-1")}>
          {t("shiftkas.panel.recounted", {
            count: formatNumber(row.recount.attempts),
            amount: signed(row.recount.first),
          })}
        </p>
      ) : null}

      <ShiftActionsBar key={row.id} onCheck={onCheck} onCloseShift={onCloseShift} salesHref={salesHref} />
    </>
  );
}

interface StepProps {
  title: string;
  time?: string | null;
  detail: ReactNode;
  last?: boolean;
  /** Not finished yet: a lime dot. */
  current?: boolean;
}

function Step({ title, time, detail, last = false, current = false }: StepProps) {
  return (
    <li className={SHIFT_KAS.step}>
      {last ? null : <span aria-hidden="true" className={SHIFT_KAS.stepLine} />}
      <span aria-hidden="true" className={current ? SHIFT_KAS.stepDotNow : SHIFT_KAS.stepDot} />
      <div className="min-w-0 flex-1">
        <div className={SHIFT_KAS.stepHead}>
          <span>{title}</span>
          {time ? <span className={SHIFT_KAS.stepTime}>{time}</span> : null}
        </div>
        {detail ? <span className={SHIFT_KAS.stepDetail}>{detail}</span> : null}
      </div>
    </li>
  );
}

/** An open shift can be closed, a closed one checked; the sales open for both. */
function ShiftActionsBar({
  onCheck,
  onCloseShift,
  salesHref,
}: Pick<ShiftDetailData, "onCheck" | "onCloseShift" | "salesHref">) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ShiftFailure | null>(null);

  const check = async () => {
    if (!onCheck || busy) return;
    setBusy(true);
    setError(null);
    setError(await onCheck());
    setBusy(false);
  };

  return (
    <>
      {error ? (
        <p role="alert" className={cn(SHIFT_KAS.formError, "m-0")}>
          {t(`shift.error.${error}`)}
        </p>
      ) : null}
      {onCheck || onCloseShift || salesHref ? (
        <div className={SHIFT_KAS.formActions}>
          {onCheck ? (
            <button type="button" onClick={() => void check()} disabled={busy} className={SHIFT_KAS.primaryButton}>
              {busy ? t("shiftkas.panel.checking") : t("shiftkas.panel.check")}
            </button>
          ) : null}
          {onCloseShift ? (
            <button type="button" onClick={onCloseShift} aria-haspopup="dialog" className={SHIFT_KAS.actionButton}>
              {t("shift.close.submit")}
            </button>
          ) : null}
          {salesHref ? (
            <Link href={salesHref} className={SHIFT_KAS.actionButton}>
              {t("shiftkas.panel.sales")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

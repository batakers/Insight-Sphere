"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah, signedList } from "@/app/lib/format";
import { moneyLines, type ShiftFailure } from "@/app/lib/shift-cash";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { PettyRow, ShiftRow } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { Timeline, TimelineStep } from "../Timeline";
import { branchLabel, cashierLabel, countLabel, shortDate } from "./shift-text";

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
}: ShiftDetailData & PanelFrame) {
  const { t, lang } = useTranslation();
  const at = (stepDay: string, minutes: number) => {
    const clock = formatClock(minutes, lang);
    return stepDay === day ? clock : `${shortDate(stepDay, lang)}, ${clock}`;
  };
  const signed = (amount: number) => formatRupiah(amount, { signed: amount > 0 });
  const difference = row.difference;

  return (
    <>
      <PanelHead
        title={cashierLabel(t, row)}
        avatar={
          <span aria-hidden="true" className={SHIFT_KAS.avatarLg}>
            {row.initial}
          </span>
        }
        onClose={onClose}
        inDialog={inDialog}
        titleId={titleId}
      >
        <PanelMeta>{branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })}</PanelMeta>
      </PanelHead>

      <div className={SHIFT_KAS.chips}>
        <Badge variant={row.open ? "lime" : "muted"}>
          {row.open ? t("shiftkas.status.open") : t("shiftkas.status.closed")}
        </Badge>
        {difference != null && difference !== 0 ? (
          <Badge variant="danger">{difference < 0 ? t("shiftkas.panel.short") : t("shiftkas.panel.over")}</Badge>
        ) : null}
        {row.before.length > 0 ? (
          <Badge variant="danger">
            {t(difference === 0 ? "shiftkas.panel.match_recounted" : "shiftkas.panel.changed_recounted")}
          </Badge>
        ) : null}
        {difference === 0 && row.before.length === 0 ? <Badge variant="lime">{t("shiftkas.panel.match")}</Badge> : null}
      </div>

      <Timeline aria-label={t("shiftkas.panel.steps")}>
        <TimelineStep
          title={t("shiftkas.panel.opened")}
          time={at(row.startDay, row.startMinutes)}
          details={[t("shiftkas.panel.opened_with", { amount: formatRupiah(row.opening) })]}
        />
        {petty?.map((entry) => (
          <TimelineStep
            key={entry.id}
            title={t(entry.amount < 0 ? "shiftkas.panel.petty_out" : "shiftkas.panel.petty_in")}
            time={at(entry.day, entry.minutes)}
            details={[`${entry.description} · ${signed(entry.amount)}`]}
          />
        ))}
        {row.open ? (
          <TimelineStep
            last
            state="now"
            title={row.countPending ? t("shiftkas.panel.counted_open") : t("shiftkas.panel.running")}
            details={[
              row.countPending
                ? t("shiftkas.panel.counted_help")
                : row.expected == null
                  ? t("shiftkas.panel.running_help")
                  : null,
            ]}
          />
        ) : (
          <>
            <TimelineStep
              title={t("shiftkas.panel.closed")}
              time={row.endDay != null && row.endMinutes != null ? at(row.endDay, row.endMinutes) : null}
              details={[
                row.counted != null ? t("shiftkas.panel.closed_with", { amount: formatRupiah(row.counted) }) : null,
              ]}
            />
            {row.check ? (
              <TimelineStep
                last
                title={t("shiftkas.status.checked")}
                time={at(row.check.day, row.check.minutes)}
                details={[row.check.by ? t("shiftkas.panel.checked_by", { name: row.check.by }) : null]}
              />
            ) : (
              <TimelineStep
                last
                state="now"
                title={t("shiftkas.panel.waiting")}
                details={[t("shiftkas.panel.waiting_help")]}
              />
            )}
          </>
        )}
      </Timeline>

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
        <div className={SHIFT_KAS.sums}>
          <dl aria-label={t("shiftkas.panel.counts")} className={SHIFT_KAS.sumList}>
            {(
              [
                ["shiftkas.panel.count_first", row.recount.first],
                ["shiftkas.panel.count_last", row.recount.last],
              ] as const
            ).map(([label, count]) =>
              count ? (
                <div key={label} className={SHIFT_KAS.sumRow}>
                  <dt className={SHIFT_KAS.sumLabel}>{t(label)}</dt>
                  <dd className={SHIFT_KAS.sumValue}>
                    {formatRupiah(count.counted)} · {countLabel(t, count.difference)}
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
          <p className={SHIFT_KAS.boxHelp}>
            {t("shiftkas.panel.recounted", { count: formatNumber(row.recount.attempts) })}
            {row.before.length > 0
              ? ` ${t("shiftkas.panel.recounted_before", { amount: signedList(row.before) })}`
              : null}
          </p>
        </div>
      ) : null}

      <ShiftActionsBar key={row.id} onCheck={onCheck} onCloseShift={onCloseShift} salesHref={salesHref} />
    </>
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
        <ErrorNote>{t(`shift.error.${error}`)}</ErrorNote>
      ) : null}
      {onCheck || onCloseShift || salesHref ? (
        <div className={SHIFT_KAS.formActions}>
          {onCheck ? (
            <Button size="lg" onClick={() => void check()} busy={busy} busyLabel={t("shiftkas.panel.checking")}>
              {t("shiftkas.panel.check")}
            </Button>
          ) : null}
          {onCloseShift ? (
            <Button variant="outline" size="lg" onClick={onCloseShift} aria-haspopup="dialog">
              {t("shift.close.submit")}
            </Button>
          ) : null}
          {salesHref ? (
            <Button asChild variant="outline" size="lg">
              <Link href={salesHref}>{t("shiftkas.panel.sales")}</Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

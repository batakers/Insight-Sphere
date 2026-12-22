"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { discountTag, type RiwayatRow } from "@/app/lib/riwayat-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";
import { methodLabel, percentText } from "./riwayat-text";

interface RiwayatDetailProps {
  row: RiwayatRow;
  onClose: () => void;
  /** Inside the sheet the heading is the dialog's title. */
  inDialog: boolean;
  titleId: string;
}

/** One sale: when and where, how it was paid, how the total adds up, and who was involved. */
export function RiwayatDetail({ row, onClose, inDialog, titleId }: RiwayatDetailProps) {
  const { t, lang } = useTranslation();
  const branch = branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
  const mark = discountTag(row);
  const people = [
    { role: `${t("riwayat.panel.cashier_role")} · ${branch}`, name: cashierLabel(t, row), initial: row.initial },
    ...(mark?.approver
      ? [
          {
            role: t("riwayat.panel.approver_role"),
            name: mark.approver,
            initial: mark.approver.charAt(0).toUpperCase(),
          },
        ]
      : []),
  ];

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={RIWAYAT.codeTitle}>
      {row.code}
    </h2>
  );

  return (
    <>
      <div className={RIWAYAT.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={RIWAYAT.panelMeta}>
            {formatFactsDate(`${row.day}T12:00:00+07:00`, lang)} {formatClock(row.minutes, lang)} · {branch}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("riwayat.panel.close")} className={RIWAYAT.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      <div className={RIWAYAT.chips}>
        <span className={cn(RIWAYAT.chipBase, RIWAYAT.chipGood)}>
          {t("riwayat.panel.paid", { method: methodLabel(t, row) })}
        </span>
      </div>

      <dl aria-label={t("riwayat.panel.sums")} className={RIWAYAT.sums}>
        {mark ? (
          <>
            <div className={RIWAYAT.sumRow}>
              <dt className={RIWAYAT.sumLabel}>{t("riwayat.panel.subtotal")}</dt>
              <dd className={RIWAYAT.sumValue}>{formatRupiah(row.subtotal)}</dd>
            </div>
            <div className={RIWAYAT.sumRow}>
              <dt className={RIWAYAT.sumLabel}>
                {mark.kind === "percent"
                  ? t("riwayat.panel.discount_pct", { value: percentText(mark.value) })
                  : t("riwayat.panel.discount")}
              </dt>
              <dd className={RIWAYAT.sumValue}>{formatRupiah(-row.discount)}</dd>
            </div>
          </>
        ) : null}
        <div className={cn(RIWAYAT.sumRow, mark && RIWAYAT.sumTotal)}>
          <dt className="font-medium">{t("riwayat.panel.total")}</dt>
          <dd className={RIWAYAT.total}>{formatRupiah(row.total)}</dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2">
        <p className={RIWAYAT.boxLabel}>{t("riwayat.panel.people")}</p>
        <ul className={RIWAYAT.people}>
          {people.map((person) => (
            <li key={person.role} className={RIWAYAT.person}>
              <span aria-hidden="true" className={RIWAYAT.avatarLg}>
                {person.initial}
              </span>
              <span className="min-w-0">
                <span className="block break-words">{person.name}</span>
                <span className={RIWAYAT.timeDay}>{person.role}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

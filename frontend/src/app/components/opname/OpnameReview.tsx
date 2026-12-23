"use client";

import { useId } from "react";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { OPNAME } from "@/app/lib/opname-ui";
import type { CountReview } from "@/app/lib/opname-view";
import { GERAK_RULES, type MovementFailure } from "@/app/lib/pergerakan-view";
import { amountLabel, quantityLabel } from "../pergerakan/gerak-text";

interface OpnameReviewProps {
  review: CountReview;
  note: string;
  busy: boolean;
  failure: MovementFailure | null;
  onNote: (note: string) => void;
  onBack: () => void;
  onSave: () => void;
}

/** Every difference with the system stock, before anything is saved. */
export function OpnameReview({ review, note, busy, failure, onNote, onBack, onSave }: OpnameReviewProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onSave();
      }}
      className={OPNAME.column}
    >
      <section aria-label={t("opname.review.label")} className={OPNAME.card}>
        {review.differences.length > 0 ? (
          <ul className={OPNAME.rows}>
            {review.differences.map(({ line, counted, difference }) => (
              <li key={line.productId} className={OPNAME.row}>
                <span className={OPNAME.rowText}>
                  {line.name}
                  <span className={OPNAME.note}>
                    {t("opname.review.numbers", {
                      system: amountLabel(line.system, null),
                      counted: amountLabel(counted, line.unit),
                    })}
                  </span>
                </span>
                <span className={OPNAME.differenceTag}>{quantityLabel({ quantity: difference, unit: line.unit })}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className={OPNAME.reviewFacts}>
          {review.matched > 0 ? (
            <p className="m-0 pt-2">{t("opname.review.matched", { count: formatNumber(review.matched) })}</p>
          ) : null}
          {review.uncounted > 0 ? (
            <p className="m-0 pt-1">{t("opname.review.uncounted", { count: formatNumber(review.uncounted) })}</p>
          ) : null}
        </div>
      </section>

      <div>
        <label htmlFor={`${id}-note`} className={OPNAME.label}>
          {t("opname.review.note")}
        </label>
        <input
          id={`${id}-note`}
          type="text"
          autoComplete="off"
          maxLength={GERAK_RULES.maxNote}
          value={note}
          onChange={(event) => onNote(event.target.value)}
          aria-describedby={`${id}-note-help`}
          className={OPNAME.input}
        />
        <p id={`${id}-note-help`} className={OPNAME.fieldHelp}>
          {t("opname.review.note_help")}
        </p>
      </div>

      {failure ? (
        <p role="alert" className={`${OPNAME.formError} m-0`}>
          {t(`gerak.error.${failure.code}`)}
        </p>
      ) : null}

      <div className={OPNAME.formActions}>
        <button type="button" disabled={busy} onClick={onBack} className={OPNAME.actionButton}>
          {t("opname.review.back")}
        </button>
        <button type="submit" disabled={busy} className={OPNAME.primaryButton}>
          {busy ? t("gerak.form.saving") : t("opname.review.save")}
        </button>
      </div>
    </form>
  );
}

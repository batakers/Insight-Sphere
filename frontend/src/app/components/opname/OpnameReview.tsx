"use client";

import { useId } from "react";
import { RevealGroup, RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { TextField } from "@/app/components/ui/field";
import { Item, ItemContent, ItemDescription } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { OPNAME } from "@/app/lib/opname-ui";
import type { CountReview } from "@/app/lib/opname-view";
import { GERAK_RULES, type MovementFailure } from "@/app/lib/pergerakan-view";
import { LIST_CARD } from "../ListCard";
import { ErrorNote } from "../Notes";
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
      <RevealGroup>
        <Card aria-label={t("opname.review.label")} className={LIST_CARD}>
          {review.differences.length > 0 ? (
            <ul className={OPNAME.rows}>
              {review.differences.map(({ line, counted, difference }) => (
                <Item key={line.productId} asChild variant="static" className="flex-wrap items-center gap-y-1 py-2">
                  <RevealRow>
                    <ItemContent className="text-body leading-tight break-words">
                      {line.name}
                      <ItemDescription>
                        {t("opname.review.numbers", {
                          system: amountLabel(line.system, null),
                          counted: amountLabel(counted, line.unit),
                        })}
                      </ItemDescription>
                    </ItemContent>
                    <Badge variant="danger">{quantityLabel({ quantity: difference, unit: line.unit })}</Badge>
                  </RevealRow>
                </Item>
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
        </Card>
      </RevealGroup>

      <TextField
        id={id}
        label={t("opname.review.note")}
        help={t("opname.review.note_help")}
        maxLength={GERAK_RULES.maxNote}
        value={note}
        onChange={onNote}
      />

      {failure ? (
        <ErrorNote>{t(`gerak.error.${failure.code}`)}</ErrorNote>
      ) : null}

      <div className={OPNAME.formActions}>
        <Button variant="outline" size="lg" disabled={busy} onClick={onBack}>
          {t("opname.review.back")}
        </Button>
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? t("gerak.form.saving") : t("opname.review.save")}
        </Button>
      </div>
    </form>
  );
}

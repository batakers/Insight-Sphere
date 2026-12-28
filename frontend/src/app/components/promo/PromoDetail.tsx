"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import type { PromoResult } from "@/app/hooks/usePromos";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { formatWib, type PromoFailure } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem } from "@/app/lib/promos-client";
import { ConfirmDialog } from "../ConfirmDialog";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, type PanelFrame } from "../PanelHead";
import { PromoStatus, targetNames, useCutText, useTargetSummary } from "./PromoStatus";

export interface PromoDetailProps extends PanelFrame {
  promo: PromoItem;
  /** The same promo with everything it is for, once it is loaded. */
  whole: PromoItem | null;
  /** Set when that could not be loaded. */
  loadError: { retry: () => void; retrying: boolean } | null;
  /** Just saved with the form that was here. */
  justSaved: boolean;
  branchText: (storeNbrs: readonly number[]) => string;
  stop: (id: string) => Promise<PromoResult<void>>;
  onEdit: () => void;
  onClose: () => void;
}

/** Everything about one promo. A finished promo can only be read. */
export function PromoDetail({
  promo,
  whole,
  loadError,
  justSaved,
  branchText,
  stop,
  onEdit,
  onClose,
  inDialog,
  titleId,
}: PromoDetailProps) {
  const { t, lang } = useTranslation();
  const cutText = useCutText();
  const summary = useTargetSummary();
  const [failure, setFailure] = useState<PromoFailure | null>(null);
  const running = promo.status === "running";

  const handleStop = async () => {
    setFailure(null);
    const result = await stop(promo.id);
    if (!result.ok) setFailure(result.failure);
    else if (!running) onClose();
  };

  const rows = [
    {
      label: t("promo.form.value"),
      value: promo.kind === "amount" ? t("promo.per_unit", { amount: cutText(promo) }) : cutText(promo),
    },
    { label: t(`promo.target.${promo.target}`), value: whole ? targetNames(whole).join(", ") : summary(promo) },
    { label: t("promo.form.branches"), value: branchText(promo.store_nbrs) },
    { label: t("promo.form.starts"), value: t("promo.wib", { time: formatWib(promo.starts_at, lang) }) },
    { label: t("promo.form.ends"), value: t("promo.wib", { time: formatWib(promo.ends_at, lang) }) },
    { label: t("promo.detail.sold"), value: formatNumber(promo.sold_quantity) },
    { label: t("promo.detail.amount"), value: formatRupiah(promo.promo_amount) },
  ];

  return (
    <>
      <PanelHead title={promo.name} onClose={onClose} inDialog={inDialog} titleId={titleId}>
        <PromoStatus status={promo.status} />
      </PanelHead>
      {justSaved ? <SavedNote>{t("promo.saved")}</SavedNote> : null}

      <dl className="m-0 flex flex-col">
        {rows.map((row) => (
          <div key={row.label} className={PROMO.priceRow}>
            <dt className="shrink-0 text-text-secondary">{row.label}</dt>
            <dd className={`${PROMO.priceValue} py-2 text-right`}>{row.value}</dd>
          </div>
        ))}
      </dl>
      {loadError ? (
        <ErrorNote onRetry={loadError.retry} retrying={loadError.retrying}>
          {t("promo.detail.load_error")}
        </ErrorNote>
      ) : null}
      {failure ? (
        <ErrorNote>{t(`promo.error.${failure}`)}</ErrorNote>
      ) : null}

      {promo.status === "finished" ? null : (
        <div className={PROMO.formActions}>
          <ConfirmDialog
            title={t(running ? "promo.stop_title" : "promo.cancel_title", { name: promo.name })}
            description={t(running ? "promo.stop_confirm" : "promo.cancel_confirm")}
            confirmLabel={t(running ? "promo.stop" : "promo.cancel")}
            cancelLabel={t("promo.keep")}
            onConfirm={handleStop}
            fallbackId={titleId}
          >
            <Button variant="outline" size="lg">
              {t(running ? "promo.stop" : "promo.cancel")}
            </Button>
          </ConfirmDialog>
          <Button variant="outline" size="lg" onClick={onEdit} disabled={!whole}>
            <Pencil aria-hidden="true" />
            {t("promo.edit")}
          </Button>
        </div>
      )}
    </>
  );
}

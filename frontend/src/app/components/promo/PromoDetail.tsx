"use client";

import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/app/components/ui/alert-dialog";
import { Button } from "@/app/components/ui/button";
import type { PromoResult } from "@/app/hooks/usePromos";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { formatWib, type PromoFailure } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem } from "@/app/lib/promos-client";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, type PanelFrame } from "../PanelHead";
import { PromoStatus, useCutText } from "./PromoStatus";

export interface PromoDetailProps extends PanelFrame {
  promo: PromoItem;
  /** Just saved with the form that was here. */
  justSaved: boolean;
  branchText: (storeNbrs: readonly number[]) => string;
  stop: (id: string) => Promise<PromoResult<void>>;
  onEdit: () => void;
  onClose: () => void;
}

/** Everything about one promo. A finished promo can only be read. */
export function PromoDetail({ promo, justSaved, branchText, stop, onEdit, onClose, inDialog, titleId }: PromoDetailProps) {
  const { t, lang } = useTranslation();
  const cutText = useCutText();
  const stopRef = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PromoFailure | null>(null);
  const names = promo.target === "category" ? promo.categories : promo.products.map((product) => product.name);
  const running = promo.status === "running";

  const handleStop = async () => {
    setBusy(true);
    setFailure(null);
    const result = await stop(promo.id);
    setBusy(false);
    setConfirming(false);
    if (!result.ok) setFailure(result.failure);
    else if (!running) onClose();
  };

  const rows = [
    {
      label: t("promo.form.value"),
      value: promo.kind === "amount" ? t("promo.per_unit", { amount: cutText(promo) }) : cutText(promo),
    },
    { label: t(`promo.target.${promo.target}`), value: names.join(", ") },
    { label: t("promo.form.branches"), value: branchText(promo.store_nbrs) },
    { label: t("promo.form.starts"), value: t("promo.wib", { time: formatWib(promo.starts_at, lang) }) },
    { label: t("promo.form.ends"), value: t("promo.wib", { time: formatWib(promo.ends_at, lang) }) },
    { label: t("promo.detail.sold"), value: formatNumber(promo.sold_quantity) },
    { label: t("promo.detail.amount"), value: formatRupiah(promo.promo_amount) },
  ];

  return (
    <AlertDialog
      open={confirming}
      onOpenChange={(next) => {
        if (!busy) setConfirming(next);
      }}
    >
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
      {failure ? (
        <ErrorNote>{t(`promo.error.${failure}`)}</ErrorNote>
      ) : null}

      {promo.status === "finished" ? null : (
        <div className={PROMO.formActions}>
          <AlertDialogTrigger asChild>
            <Button ref={stopRef} variant="outline" size="lg">
              {t(running ? "promo.stop" : "promo.cancel")}
            </Button>
          </AlertDialogTrigger>
          <Button variant="outline" size="lg" onClick={onEdit}>
            <Pencil aria-hidden="true" />
            {t("promo.edit")}
          </Button>
        </div>
      )}
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          // Once the promo has ended, the button that opened this is gone.
          if (stopRef.current) return;
          event.preventDefault();
          document.getElementById(titleId)?.focus();
        }}
      >
        <AlertDialogTitle>{t(running ? "promo.stop_title" : "promo.cancel_title", { name: promo.name })}</AlertDialogTitle>
        <AlertDialogDescription>{t(running ? "promo.stop_confirm" : "promo.cancel_confirm")}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline" size="lg" disabled={busy}>
              {t("promo.keep")}
            </Button>
          </AlertDialogCancel>
          <Button size="lg" disabled={busy} onClick={() => void handleStop()}>
            {t(running ? "promo.stop" : "promo.cancel")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

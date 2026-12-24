"use client";

import { useState } from "react";
import { Pencil, X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { SheetTitle } from "@/app/components/ui/sheet";
import type { PromoResult } from "@/app/hooks/usePromos";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { formatWib, type PromoFailure } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem } from "@/app/lib/promos-client";
import { PromoStatus, useCutText } from "./PromoStatus";

export interface PromoDetailProps {
  promo: PromoItem;
  branchText: (storeNbrs: readonly number[]) => string;
  stop: (id: string) => Promise<PromoResult<void>>;
  onEdit: () => void;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
}

/** Everything about one promo. A finished promo can only be read. */
export function PromoDetail({ promo, branchText, stop, onEdit, onClose, inDialog, titleId }: PromoDetailProps) {
  const { t, lang } = useTranslation();
  const cutText = useCutText();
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

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={PROMO.panelTitle}>
      {promo.name}
    </h2>
  );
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
    <>
      <div className={PROMO.panelHead}>
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          {inDialog ? <SheetTitle asChild>{heading}</SheetTitle> : heading}
          <PromoStatus status={promo.status} />
        </div>
        <Button variant="secondary" size="icon" onClick={onClose} aria-label={t("promo.close")}>
          <X aria-hidden="true" />
        </Button>
      </div>

      <dl className="m-0 flex flex-col">
        {rows.map((row) => (
          <div key={row.label} className={PROMO.priceRow}>
            <dt className="shrink-0 text-text-secondary">{row.label}</dt>
            <dd className={`${PROMO.priceValue} py-2 text-right`}>{row.value}</dd>
          </div>
        ))}
      </dl>
      {failure ? (
        <p role="alert" className={`${PROMO.formError} m-0`}>
          {t(`promo.error.${failure}`)}
        </p>
      ) : null}

      {promo.status === "finished" ? null : confirming ? (
        <div role="alertdialog" aria-label={t(running ? "promo.stop" : "promo.cancel")} className={PROMO.confirm}>
          <p className="m-0">{t(running ? "promo.stop_confirm" : "promo.cancel_confirm")}</p>
          <div className={PROMO.formActions}>
            <Button variant="outline" size="lg" disabled={busy} onClick={() => setConfirming(false)}>
              {t("promo.keep")}
            </Button>
            <Button size="lg" disabled={busy} onClick={() => void handleStop()}>
              {t(running ? "promo.stop" : "promo.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className={PROMO.formActions}>
          <Button variant="outline" size="lg" onClick={() => setConfirming(true)}>
            {t(running ? "promo.stop" : "promo.cancel")}
          </Button>
          <Button variant="outline" size="lg" onClick={onEdit}>
            <Pencil aria-hidden="true" />
            {t("promo.edit")}
          </Button>
        </div>
      )}
    </>
  );
}

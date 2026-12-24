"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import type { LayananResult } from "@/app/hooks/useLayanan";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { LAYANAN } from "@/app/lib/layanan-ui";
import type { LayananFailure } from "@/app/lib/layanan-view";
import type { ServiceItem } from "@/app/lib/services-client";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";

export interface LayananDetailProps extends PanelFrame {
  service: ServiceItem;
  /** Just saved with the form that was here. */
  justSaved: boolean;
  /** Branches this account may switch; null while loading. */
  branches: { store_nbr: number; name: string }[] | null;
  setEnabled: (id: string, storeNbr: number, enabled: boolean) => Promise<LayananResult>;
  /** Absent for a stock manager, who only switches the own branch. */
  onEdit?: () => void;
  onClose: () => void;
}

/** Prices, the default for the queue, and where the service is sold now. */
export function LayananDetail({
  service,
  justSaved,
  branches,
  setEnabled,
  onEdit,
  onClose,
  inDialog,
  titleId,
}: LayananDetailProps) {
  const { t } = useTranslation();
  const [busyBranch, setBusyBranch] = useState<number | null>(null);
  const [failure, setFailure] = useState<LayananFailure | null>(null);

  const toggle = async (storeNbr: number, enabled: boolean) => {
    setBusyBranch(storeNbr);
    setFailure(null);
    const result = await setEnabled(service.id, storeNbr, enabled);
    setBusyBranch(null);
    if (!result.ok) setFailure(result.failure);
  };

  const prices = [
    { label: t("layanan.detail.base", { unit: service.unit }), value: formatRupiah(service.price) },
    ...service.tiers.map((tier) => ({
      label: t("layanan.detail.from", { quantity: formatNumber(tier.min_quantity), unit: service.unit }),
      value: formatRupiah(tier.price),
    })),
    { label: t("layanan.form.cost"), value: service.cost_price ? formatRupiah(service.cost_price) : "—" },
    {
      label: t("layanan.form.waiting"),
      value: service.needs_waiting
        ? t("layanan.detail.minutes", { minutes: formatNumber(service.work_minutes ?? 0) })
        : t("layanan.detail.no_wait"),
    },
  ];

  return (
    <>
      <PanelHead title={service.name} onClose={onClose} inDialog={inDialog} titleId={titleId}>
        <PanelMeta>
          <span className="font-mono">{service.sku}</span> · {service.category}
        </PanelMeta>
      </PanelHead>
      {justSaved ? <SavedNote>{t("layanan.saved")}</SavedNote> : null}

      <dl className="m-0 flex flex-col">
        {prices.map((row) => (
          <div key={row.label} className={LAYANAN.priceRow}>
            <dt className="text-text-secondary">{row.label}</dt>
            <dd className={LAYANAN.priceValue}>{row.value}</dd>
          </div>
        ))}
      </dl>

      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={LAYANAN.sectionLabel}>{t("layanan.detail.branches")}</legend>
        {(branches ?? []).map((branch) => (
          <label key={branch.store_nbr} className={LAYANAN.check}>
            {branch.name}
            <Checkbox
              checked={!service.off_branches.includes(branch.store_nbr)}
              disabled={busyBranch != null}
              onCheckedChange={(checked) => void toggle(branch.store_nbr, checked === true)}
            />
          </label>
        ))}
        <p className={LAYANAN.fieldHelp}>{t("layanan.detail.branches_help")}</p>
      </fieldset>
      {failure ? (
        <ErrorNote>{t(`layanan.error.${failure}`)}</ErrorNote>
      ) : null}

      {onEdit ? (
        <Button variant="outline" onClick={onEdit}>
          <Pencil aria-hidden="true" />
          {t("layanan.edit")}
        </Button>
      ) : null}
    </>
  );
}

"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { CheckField, FieldLegend, FieldNote, FieldSet, TextField } from "@/app/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import type { PromoOption } from "@/app/hooks/usePromoChoices";
import type { PromoResult } from "@/app/hooks/usePromos";
import { useRefusedForm } from "@/app/hooks/useRefusedForm";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import {
  promoCut,
  promoErrors,
  promoForm,
  promoPayload,
  promoValue,
  type PromoFailure,
  type PromoField,
  type PromoForm as FormValues,
} from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import type { PromoItem, PromoRequest } from "@/app/lib/promos-client";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { TargetPicker } from "./TargetPicker";

const PREVIEW_ROWS = 3;

export interface PromoFormProps extends PanelFrame {
  /** null for a new promo. */
  promo: PromoItem | null;
  choices: { product: PromoOption[]; service: PromoOption[] } | null;
  branches: { store_nbr: number; name: string }[] | null;
  save: (id: string | null, body: PromoRequest) => Promise<PromoResult<PromoItem>>;
  onSaved: (promo: PromoItem) => void;
  onClose: () => void;
}

/** Promo baru or Ubah promo. Runs by itself on the schedule; the times are WIB. */
export function PromoForm({
  promo,
  choices,
  branches,
  save,
  onSaved,
  onClose,
  inDialog,
  titleId,
}: PromoFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<FormValues>(() => promoForm(promo, Date.now()));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PromoFailure | null>(null);
  const errors = showErrors ? promoErrors(form) : {};
  const id = (name: string) => `${titleId}-${name}`;

  const edit = (patch: Partial<FormValues>) => setForm((current) => ({ ...current, ...patch }));
  const everything = useMemo(() => (choices ? [...choices.product, ...choices.service] : []), [choices]);
  const categories = useMemo(
    () => [...new Set(everything.map((option) => option.category))].filter(Boolean).sort((a, b) => a.localeCompare(b, "id")),
    [everything],
  );
  const options =
    choices === null
      ? null
      : form.target === "category"
        ? categories.map((category) => ({ id: category, label: category }))
        : choices[form.target];

  const cut = promoValue(form);
  const preview =
    cut === null
      ? []
      : everything
          .filter((option) =>
            form.chosen.some((choice) => choice.id === (form.target === "category" ? option.category : option.id)),
          )
          .slice(0, PREVIEW_ROWS);

  const { formRef, refuse } = useRefusedForm();
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (Object.keys(promoErrors(form)).length > 0) return refuse();
    setBusy(true);
    setFailure(null);
    const result = await save(promo?.id ?? null, promoPayload(form));
    setBusy(false);
    if (result.ok) onSaved(result.value);
    else setFailure(result.failure);
  };

  const errorText = (field: PromoField) => {
    const error = errors[field];
    if (!error) return undefined;
    if (error === "percent") return t("promo.form.percent_invalid");
    if (error === "amount") return t("promo.form.amount_invalid");
    return t(error === "order" ? "promo.form.end_order" : "promo.form.required");
  };
  const branchState = errors.branches
    ? { "aria-invalid": true, "aria-describedby": `${id("branches")}-note` }
    : {};

  return (
    <>
      <PanelHead
        title={t(promo ? "promo.edit" : "promo.new")}
        onClose={onClose}
        takesFocus
        inDialog={inDialog}
        titleId={titleId}
      >
        <PanelMeta>{t("promo.form.automatic")}</PanelMeta>
      </PanelHead>

      {failure ? <ErrorNote>{t(`promo.error.${failure}`)}</ErrorNote> : null}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className={PROMO.form} aria-labelledby={titleId}>
        <TextField
          id={id("name")}
          label={t("promo.form.name")}
          maxLength={120}
          value={form.name}
          onChange={(name) => edit({ name })}
          error={errorText("name")}
        />

        <FieldSet>
          <FieldLegend>{t("promo.form.value")}</FieldLegend>
          <ToggleGroup
            aria-label={t("promo.form.kind")}
            value={form.kind}
            onValueChange={(kind) => edit({ kind, value: "" })}
          >
            <ToggleGroupItem value="amount">{t("promo.form.kind_amount")}</ToggleGroupItem>
            <ToggleGroupItem value="percent">{t("promo.form.kind_percent")}</ToggleGroupItem>
          </ToggleGroup>
          <TextField
            id={id("value")}
            label={t(form.kind === "amount" ? "promo.form.amount" : "promo.form.percent")}
            inputMode={form.kind === "amount" ? "numeric" : "decimal"}
            maxLength={13}
            value={form.value}
            onChange={(value) => edit({ value })}
            error={errorText("value")}
          />
        </FieldSet>

        <FieldSet>
          <FieldLegend>{t("promo.form.target")}</FieldLegend>
          <ToggleGroup
            aria-label={t("promo.form.target")}
            value={form.target}
            onValueChange={(target) => edit({ target, chosen: [] })}
          >
            {(["product", "category", "service"] as const).map((target) => (
              <ToggleGroupItem key={target} value={target}>
                {t(`promo.target.${target}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <TargetPicker
            key={form.target}
            options={options}
            chosen={form.chosen}
            onChange={(chosen) => edit({ chosen })}
            error={errorText("chosen")}
          />
        </FieldSet>

        <FieldSet className="gap-1">
          <FieldLegend className="mb-0">{t("promo.form.branches")}</FieldLegend>
          <CheckField
            label={t("promo.everywhere")}
            checked={form.everywhere}
            onChange={(everywhere) => edit({ everywhere })}
            {...branchState}
          />
          {form.everywhere
            ? null
            : (branches ?? []).map((branch) => (
                <CheckField
                  key={branch.store_nbr}
                  label={branch.name}
                  checked={form.storeNbrs.includes(branch.store_nbr)}
                  onChange={(checked) =>
                    edit({
                      storeNbrs: checked
                        ? [...form.storeNbrs, branch.store_nbr]
                        : form.storeNbrs.filter((storeNbr) => storeNbr !== branch.store_nbr),
                    })
                  }
                  {...branchState}
                />
              ))}
          <FieldNote id={id("branches")} error={errorText("branches")} />
        </FieldSet>

        {(["startsAt", "endsAt"] as const).map((field) => (
          <TextField
            key={field}
            id={id(field)}
            type="datetime-local"
            label={t("promo.wib", { time: t(field === "startsAt" ? "promo.form.starts" : "promo.form.ends") })}
            value={form[field]}
            onChange={(value) => edit({ [field]: value })}
            error={errorText(field)}
          />
        ))}

        {cut !== null && preview.length > 0 ? (
          <div className={PROMO.preview}>
            <p className={PROMO.sectionLabel}>{t("promo.form.preview")}</p>
            {preview.map((option) => (
              <p key={option.id} className={`${PROMO.previewRow} m-0`}>
                <span className="min-w-0">{option.label}</span>
                <span className={PROMO.previewPrice}>
                  <s className={PROMO.previewBefore}>{formatRupiah(option.price)}</s>
                  {formatRupiah(option.price - promoCut(form.kind, cut, option.price))}
                </span>
              </p>
            ))}
          </div>
        ) : null}

        <div className={PROMO.formActions}>
          <Button variant="outline" size="lg" disabled={busy} onClick={onClose}>
            {t("promo.form.cancel")}
          </Button>
          <Button type="submit" size="lg" busy={busy} busyLabel={t("promo.form.saving")}>
            {t("promo.form.save")}
          </Button>
        </div>
      </form>
    </>
  );
}

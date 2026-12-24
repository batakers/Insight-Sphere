"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { SheetTitle } from "@/app/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import type { PromoOption } from "@/app/hooks/usePromoChoices";
import type { PromoResult } from "@/app/hooks/usePromos";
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
import { TargetPicker } from "./TargetPicker";

const PREVIEW_ROWS = 3;

export interface PromoFormProps {
  /** null for a new promo. */
  promo: PromoItem | null;
  choices: { product: PromoOption[]; service: PromoOption[] } | null;
  branches: { store_nbr: number; name: string }[] | null;
  save: (id: string | null, body: PromoRequest) => Promise<PromoResult<PromoItem>>;
  onSaved: (promo: PromoItem) => void;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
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
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errors = showErrors ? promoErrors(form) : {};
  const id = (name: string) => `${titleId}-${name}`;

  useEffect(() => {
    if (!inDialog) headingRef.current?.focus();
  }, [inDialog]);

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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (Object.keys(promoErrors(form)).length > 0) return;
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
  const note = (field: PromoField) => {
    const text = errorText(field);
    return text ? (
      <p id={id(`${field}-error`)} className={PROMO.fieldError}>
        {text}
      </p>
    ) : null;
  };
  const invalid = (field: PromoField) =>
    errors[field] ? { "aria-invalid": true, "aria-describedby": id(`${field}-error`) } : {};

  const heading = (
    <h2
      ref={headingRef}
      tabIndex={-1}
      {...(inDialog ? {} : { id: titleId })}
      className={`${PROMO.panelTitle} outline-none`}
    >
      {t(promo ? "promo.edit" : "promo.new")}
    </h2>
  );

  return (
    <>
      <div className={PROMO.panelHead}>
        <div className="min-w-0">
          {inDialog ? <SheetTitle asChild>{heading}</SheetTitle> : heading}
          <p className={PROMO.panelMeta}>{t("promo.form.automatic")}</p>
        </div>
        <Button variant="secondary" size="icon" onClick={onClose} aria-label={t("promo.close")}>
          <X aria-hidden="true" />
        </Button>
      </div>

      {failure ? (
        <p role="alert" className={`${PROMO.formError} m-0`}>
          {t(`promo.error.${failure}`)}
        </p>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className={PROMO.form} aria-labelledby={titleId}>
        <div>
          <Label htmlFor={id("name")}>{t("promo.form.name")}</Label>
          <Input
            id={id("name")}
            type="text"
            autoComplete="off"
            maxLength={120}
            value={form.name}
            onChange={(event) => edit({ name: event.target.value })}
            {...invalid("name")}
          />
          {note("name")}
        </div>

        <div className="flex flex-col gap-2">
          <span className={PROMO.sectionLabel}>{t("promo.form.value")}</span>
          <ToggleGroup
            aria-label={t("promo.form.kind")}
            value={form.kind}
            onValueChange={(kind) => edit({ kind, value: "" })}
          >
            <ToggleGroupItem value="amount">{t("promo.form.kind_amount")}</ToggleGroupItem>
            <ToggleGroupItem value="percent">{t("promo.form.kind_percent")}</ToggleGroupItem>
          </ToggleGroup>
          <div>
            <Label htmlFor={id("value")}>
              {t(form.kind === "amount" ? "promo.form.amount" : "promo.form.percent")}
            </Label>
            <Input
              id={id("value")}
              type="text"
              inputMode={form.kind === "amount" ? "numeric" : "decimal"}
              autoComplete="off"
              maxLength={13}
              value={form.value}
              onChange={(event) => edit({ value: event.target.value })}
              {...invalid("value")}
            />
            {note("value")}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className={PROMO.sectionLabel}>{t("promo.form.target")}</span>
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
        </div>

        <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
          <legend className={PROMO.sectionLabel}>{t("promo.form.branches")}</legend>
          <label className={PROMO.check}>
            {t("promo.everywhere")}
            <Checkbox checked={form.everywhere} onCheckedChange={(checked) => edit({ everywhere: checked === true })} />
          </label>
          {form.everywhere
            ? null
            : (branches ?? []).map((branch) => (
                <label key={branch.store_nbr} className={PROMO.check}>
                  {branch.name}
                  <Checkbox
                    checked={form.storeNbrs.includes(branch.store_nbr)}
                    onCheckedChange={(checked) =>
                      edit({
                        storeNbrs: checked
                          ? [...form.storeNbrs, branch.store_nbr]
                          : form.storeNbrs.filter((storeNbr) => storeNbr !== branch.store_nbr),
                      })
                    }
                  />
                </label>
              ))}
          {note("branches")}
        </fieldset>

        {(["startsAt", "endsAt"] as const).map((field) => (
          <div key={field}>
            <Label htmlFor={id(field)}>
              {t("promo.wib", { time: t(field === "startsAt" ? "promo.form.starts" : "promo.form.ends") })}
            </Label>
            <Input
              id={id(field)}
              type="datetime-local"
              value={form[field]}
              onChange={(event) => edit({ [field]: event.target.value })}
              {...invalid(field)}
            />
            {note(field)}
          </div>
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
          <Button type="submit" size="lg" disabled={busy}>
            {t(busy ? "promo.form.saving" : "promo.form.save")}
          </Button>
        </div>
      </form>
    </>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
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
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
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

interface SegmentProps<Value extends string> {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}

function Segment<Value extends string>({ label, value, options, onChange }: SegmentProps<Value>) {
  return (
    <div role="group" aria-label={label} className={PROMO.segment}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(PROMO.segmentButton, "md:flex-1", option.value === value && PROMO.segmentActive)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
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
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={PROMO.panelMeta}>{t("promo.form.automatic")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("promo.close")} className={PROMO.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      {failure ? (
        <p role="alert" className={`${PROMO.formError} m-0`}>
          {t(`promo.error.${failure}`)}
        </p>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className={PROMO.form} aria-labelledby={titleId}>
        <div>
          <label htmlFor={id("name")} className={PROMO.label}>
            {t("promo.form.name")}
          </label>
          <input
            id={id("name")}
            type="text"
            autoComplete="off"
            maxLength={120}
            value={form.name}
            onChange={(event) => edit({ name: event.target.value })}
            {...invalid("name")}
            className={PROMO.input}
          />
          {note("name")}
        </div>

        <div className="flex flex-col gap-2">
          <span className={PROMO.sectionLabel}>{t("promo.form.value")}</span>
          <Segment
            label={t("promo.form.kind")}
            value={form.kind}
            options={[
              { value: "amount", label: t("promo.form.kind_amount") },
              { value: "percent", label: t("promo.form.kind_percent") },
            ]}
            onChange={(kind) => edit({ kind, value: "" })}
          />
          <div>
            <label htmlFor={id("value")} className={PROMO.label}>
              {t(form.kind === "amount" ? "promo.form.amount" : "promo.form.percent")}
            </label>
            <input
              id={id("value")}
              type="text"
              inputMode={form.kind === "amount" ? "numeric" : "decimal"}
              autoComplete="off"
              maxLength={13}
              value={form.value}
              onChange={(event) => edit({ value: event.target.value })}
              {...invalid("value")}
              className={PROMO.input}
            />
            {note("value")}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className={PROMO.sectionLabel}>{t("promo.form.target")}</span>
          <Segment
            label={t("promo.form.target")}
            value={form.target}
            options={(["product", "category", "service"] as const).map((target) => ({
              value: target,
              label: t(`promo.target.${target}`),
            }))}
            onChange={(target) => edit({ target, chosen: [] })}
          />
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
            <input
              type="checkbox"
              checked={form.everywhere}
              onChange={(event) => edit({ everywhere: event.target.checked })}
              className={PROMO.checkbox}
            />
          </label>
          {form.everywhere
            ? null
            : (branches ?? []).map((branch) => (
                <label key={branch.store_nbr} className={PROMO.check}>
                  {branch.name}
                  <input
                    type="checkbox"
                    checked={form.storeNbrs.includes(branch.store_nbr)}
                    onChange={(event) =>
                      edit({
                        storeNbrs: event.target.checked
                          ? [...form.storeNbrs, branch.store_nbr]
                          : form.storeNbrs.filter((storeNbr) => storeNbr !== branch.store_nbr),
                      })
                    }
                    className={PROMO.checkbox}
                  />
                </label>
              ))}
          {note("branches")}
        </fieldset>

        {(["startsAt", "endsAt"] as const).map((field) => (
          <div key={field}>
            <label htmlFor={id(field)} className={PROMO.label}>
              {t("promo.wib", { time: t(field === "startsAt" ? "promo.form.starts" : "promo.form.ends") })}
            </label>
            <input
              id={id(field)}
              type="datetime-local"
              value={form[field]}
              onChange={(event) => edit({ [field]: event.target.value })}
              {...invalid(field)}
              className={PROMO.input}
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
          <button type="button" disabled={busy} onClick={onClose} className={PROMO.actionButton}>
            {t("promo.form.cancel")}
          </button>
          <button type="submit" disabled={busy} className={PROMO.primaryButton}>
            {t(busy ? "promo.form.saving" : "promo.form.save")}
          </button>
        </div>
      </form>
    </>
  );
}

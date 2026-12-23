"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { ChevronDown, Plus, X } from "lucide-react";
import type { LayananResult } from "@/app/hooks/useLayanan";
import { useTranslation } from "@/app/i18n";
import { LAYANAN } from "@/app/lib/layanan-ui";
import {
  LAYANAN_RULES,
  LAYANAN_UNITS,
  layananErrors,
  layananForm,
  layananPayload,
  type LayananFailure,
  type LayananForm as FormValues,
} from "@/app/lib/layanan-view";
import type { ServiceItem, ServiceUpdateRequest } from "@/app/lib/services-client";
import { SIZE } from "@/app/lib/spacing";

export interface LayananFormProps {
  /** null for a new service. */
  service: ServiceItem | null;
  categories: string[];
  save: (id: string | null, sku: string, body: ServiceUpdateRequest) => Promise<LayananResult>;
  onSaved: (service: ServiceItem) => void;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
}

type TextName = "name" | "sku" | "category" | "price" | "cost" | "minutes";

/** Layanan baru or Ubah layanan. The prices count in every branch. */
export function LayananForm({ service, categories, save, onSaved, onClose, inDialog, titleId }: LayananFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<FormValues>(() => layananForm(service));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<LayananFailure | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isNew = service == null;
  const errors = showErrors ? layananErrors(form, isNew) : {};
  const id = (name: string) => `${titleId}-${name}`;

  useEffect(() => {
    if (!inDialog) headingRef.current?.focus();
  }, [inDialog]);

  const edit = (patch: Partial<FormValues>) => setForm((current) => ({ ...current, ...patch }));
  const editTier = (index: number, patch: Partial<FormValues["tiers"][number]>) =>
    edit({ tiers: form.tiers.map((tier, position) => (position === index ? { ...tier, ...patch } : tier)) });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (Object.keys(layananErrors(form, isNew)).length > 0) return;
    setBusy(true);
    setFailure(null);
    const result = await save(service?.id ?? null, form.sku.trim(), layananPayload(form));
    setBusy(false);
    if (result.ok) onSaved(result.service);
    else setFailure(result.failure);
  };

  const field = (
    name: TextName,
    options: { label: string; maxLength: number; numeric?: boolean; help?: string; error?: string; list?: string; mono?: boolean },
  ) => {
    const note = options.error ?? options.help;
    return (
      <div className="min-w-0">
        <label htmlFor={id(name)} className={LAYANAN.label}>
          {options.label}
        </label>
        <input
          id={id(name)}
          type="text"
          autoComplete="off"
          inputMode={options.numeric ? "numeric" : undefined}
          maxLength={options.maxLength}
          list={options.list}
          value={form[name]}
          onChange={(event) => edit({ [name]: event.target.value })}
          aria-invalid={options.error ? true : undefined}
          aria-describedby={note ? id(`${name}-note`) : undefined}
          className={`${LAYANAN.input} ${options.mono ? "font-mono" : ""}`}
        />
        {note ? (
          <p id={id(`${name}-note`)} className={options.error ? LAYANAN.fieldError : LAYANAN.fieldHelp}>
            {note}
          </p>
        ) : null}
      </div>
    );
  };
  const required = (name: TextName) => (errors[name] ? t("layanan.form.required") : undefined);
  const units: string[] = LAYANAN_UNITS.some((unit) => unit === form.unit) ? [...LAYANAN_UNITS] : [form.unit, ...LAYANAN_UNITS];

  const heading = (
    <h2
      ref={headingRef}
      tabIndex={-1}
      {...(inDialog ? {} : { id: titleId })}
      className={`${LAYANAN.panelTitle} outline-none`}
    >
      {t(isNew ? "layanan.new" : "layanan.edit")}
    </h2>
  );

  return (
    <>
      <div className={LAYANAN.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={LAYANAN.panelMeta}>{t("layanan.form.everywhere")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("layanan.close")} className={LAYANAN.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      {failure ? (
        <p role="alert" className={`${LAYANAN.formError} m-0`}>
          {t(`layanan.error.${failure}`)}
        </p>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className={LAYANAN.form} aria-labelledby={titleId}>
        {field("name", { label: t("layanan.form.name"), maxLength: LAYANAN_RULES.maxName, error: required("name") })}
        {isNew
          ? field("sku", {
              label: t("layanan.form.sku"),
              maxLength: LAYANAN_RULES.maxSku,
              error: required("sku"),
              help: t("layanan.form.sku_help"),
              mono: true,
            })
          : null}
        <div className={LAYANAN.formPair}>
          {field("category", {
            label: t("layanan.form.category"),
            maxLength: LAYANAN_RULES.maxCategory,
            error: required("category"),
            list: id("categories"),
          })}
          <datalist id={id("categories")}>
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <div className="min-w-0">
            <label htmlFor={id("unit")} className={LAYANAN.label}>
              {t("layanan.form.unit")}
            </label>
            <div className={LAYANAN.selectField}>
              <select
                id={id("unit")}
                value={form.unit}
                onChange={(event) => edit({ unit: event.target.value })}
                className={LAYANAN.selectInput}
              >
                {units.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <ChevronDown className={LAYANAN.selectInputIcon} aria-hidden="true" />
            </div>
          </div>
        </div>
        <div className={LAYANAN.formPair}>
          {field("price", {
            label: t("layanan.form.price", { unit: form.unit }),
            maxLength: 13,
            numeric: true,
            error: errors.price ? t("layanan.form.price_invalid") : undefined,
          })}
          {field("cost", {
            label: t("layanan.form.cost"),
            maxLength: 13,
            numeric: true,
            error: errors.cost ? t("layanan.form.number") : undefined,
            help: t("layanan.form.cost_help"),
          })}
        </div>

        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className={`${LAYANAN.label} p-0`}>{t("layanan.form.tiers")}</legend>
          <p className={`${LAYANAN.fieldHelp} mt-0`}>{t("layanan.form.tiers_help")}</p>
          {form.tiers.map((tier, index) => {
            const error = errors[`tier-${index}`];
            return (
              <div key={index}>
                <div className={LAYANAN.tier}>
                  {(["quantity", "price"] as const).map((name) => (
                    <div key={name} className="min-w-0">
                      <label htmlFor={id(`tier-${index}-${name}`)} className={LAYANAN.label}>
                        {t(name === "quantity" ? "layanan.form.tier_from" : "layanan.form.price", { unit: form.unit })}
                      </label>
                      <input
                        id={id(`tier-${index}-${name}`)}
                        type="text"
                        autoComplete="off"
                        inputMode="numeric"
                        maxLength={13}
                        value={tier[name]}
                        onChange={(event) => editTier(index, { [name]: event.target.value })}
                        aria-invalid={error === name || error === "order" ? true : undefined}
                        aria-describedby={error ? id(`tier-${index}-error`) : undefined}
                        className={LAYANAN.input}
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => edit({ tiers: form.tiers.filter((_, position) => position !== index) })}
                    aria-label={t("layanan.form.tier_remove")}
                    className={LAYANAN.close}
                  >
                    <X className={SIZE.iconMd} aria-hidden="true" />
                  </button>
                </div>
                {error ? (
                  <p id={id(`tier-${index}-error`)} className={LAYANAN.fieldError}>
                    {t(`layanan.form.tier_${error}`)}
                  </p>
                ) : null}
              </div>
            );
          })}
          {form.tiers.length < LAYANAN_RULES.maxTiers ? (
            <button
              type="button"
              onClick={() => edit({ tiers: [...form.tiers, { quantity: "", price: "" }] })}
              className={`${LAYANAN.outlineButton} self-start`}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("layanan.form.tier_add")}
            </button>
          ) : null}
        </fieldset>

        <label className={LAYANAN.check}>
          {t("layanan.form.waiting")}
          <input
            type="checkbox"
            checked={form.waiting}
            onChange={(event) => edit({ waiting: event.target.checked })}
            className={LAYANAN.checkbox}
          />
        </label>
        {form.waiting
          ? field("minutes", {
              label: t("layanan.form.minutes"),
              maxLength: 6,
              numeric: true,
              error: errors.minutes ? t("layanan.form.minutes_invalid") : undefined,
              help: t("layanan.form.minutes_help"),
            })
          : null}

        <div className={LAYANAN.formActions}>
          <button type="button" disabled={busy} onClick={onClose} className={LAYANAN.actionButton}>
            {t("layanan.form.cancel")}
          </button>
          <button type="submit" disabled={busy} className={LAYANAN.primaryButton}>
            {t(busy ? "layanan.form.saving" : "layanan.form.save")}
          </button>
        </div>
      </form>
    </>
  );
}

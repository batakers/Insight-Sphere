"use client";

import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { FieldNote, SelectField, TextField } from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import type { LayananResult } from "@/app/hooks/useLayanan";
import { useRefusedForm } from "@/app/hooks/useRefusedForm";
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
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";

export interface LayananFormProps extends PanelFrame {
  /** null for a new service. */
  service: ServiceItem | null;
  categories: string[];
  save: (id: string | null, sku: string, body: ServiceUpdateRequest) => Promise<LayananResult>;
  onSaved: (service: ServiceItem) => void;
  onClose: () => void;
}

type TextName = "name" | "sku" | "category" | "price" | "cost" | "minutes";

/** Layanan baru or Ubah layanan. The prices count in every branch. */
export function LayananForm({ service, categories, save, onSaved, onClose, inDialog, titleId }: LayananFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<FormValues>(() => layananForm(service));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<LayananFailure | null>(null);
  const isNew = service == null;
  const errors = showErrors ? layananErrors(form, isNew) : {};
  const id = (name: string) => `${titleId}-${name}`;

  const edit = (patch: Partial<FormValues>) => setForm((current) => ({ ...current, ...patch }));
  const editTier = (index: number, patch: Partial<FormValues["tiers"][number]>) =>
    edit({ tiers: form.tiers.map((tier, position) => (position === index ? { ...tier, ...patch } : tier)) });

  const { formRef, refuse } = useRefusedForm();
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (Object.keys(layananErrors(form, isNew)).length > 0) return refuse();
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
    return (
      <TextField
        id={id(name)}
        label={options.label}
        error={options.error}
        help={options.help}
        inputMode={options.numeric ? "numeric" : undefined}
        maxLength={options.maxLength}
        list={options.list}
        value={form[name]}
        onChange={(value) => edit({ [name]: value })}
        className={options.mono ? "font-mono" : undefined}
      />
    );
  };
  const required = (name: TextName) => (errors[name] ? t("layanan.form.required") : undefined);
  const units: string[] = LAYANAN_UNITS.some((unit) => unit === form.unit) ? [...LAYANAN_UNITS] : [form.unit, ...LAYANAN_UNITS];

  return (
    <>
      <PanelHead
        title={t(isNew ? "layanan.new" : "layanan.edit")}
        onClose={onClose}
        takesFocus
        inDialog={inDialog}
        titleId={titleId}
      >
        <PanelMeta>{t("layanan.form.everywhere")}</PanelMeta>
      </PanelHead>

      {failure ? <ErrorNote>{t(`layanan.error.${failure}`)}</ErrorNote> : null}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className={LAYANAN.form} aria-labelledby={titleId}>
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
          <SelectField id={id("unit")} label={t("layanan.form.unit")} value={form.unit} onChange={(unit) => edit({ unit })}>
            {units.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </SelectField>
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
                      <Label htmlFor={id(`tier-${index}-${name}`)}>
                        {t(name === "quantity" ? "layanan.form.tier_from" : "layanan.form.price", { unit: form.unit })}
                      </Label>
                      <Input
                        id={id(`tier-${index}-${name}`)}
                        type="text"
                        autoComplete="off"
                        inputMode="numeric"
                        maxLength={13}
                        value={tier[name]}
                        onChange={(event) => editTier(index, { [name]: event.target.value })}
                        aria-invalid={error === name || error === "order" ? true : undefined}
                        aria-describedby={error ? id(`tier-${index}-note`) : undefined}
                      />
                    </div>
                  ))}
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={() => edit({ tiers: form.tiers.filter((_, position) => position !== index) })}
                    aria-label={t("layanan.form.tier_remove")}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
                <FieldNote id={id(`tier-${index}`)} error={error ? t(`layanan.form.tier_${error}`) : null} />
              </div>
            );
          })}
          {form.tiers.length < LAYANAN_RULES.maxTiers ? (
            <Button
              variant="outline"
              onClick={() => edit({ tiers: [...form.tiers, { quantity: "", price: "" }] })}
              className="self-start"
            >
              <Plus aria-hidden="true" />
              {t("layanan.form.tier_add")}
            </Button>
          ) : null}
        </fieldset>

        <label className={LAYANAN.check}>
          {t("layanan.form.waiting")}
          <Checkbox checked={form.waiting} onCheckedChange={(checked) => edit({ waiting: checked === true })} />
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
          <Button variant="outline" size="lg" disabled={busy} onClick={onClose}>
            {t("layanan.form.cancel")}
          </Button>
          <Button type="submit" size="lg" disabled={busy}>
            {t(busy ? "layanan.form.saving" : "layanan.form.save")}
          </Button>
        </div>
      </form>
    </>
  );
}

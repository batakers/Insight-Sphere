"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { SelectField, TextField } from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { Skeleton } from "@/app/components/ui/skeleton";
import { DEFAULT_INVENTORY_UNIT, INVENTORY_UNITS } from "@/app/domain/constants";
import type { SaveBarang } from "@/app/hooks/useBarangSave";
import { useTranslation } from "@/app/i18n";
import {
  BARANG_RULES,
  barangFormErrors,
  createPayload,
  editDraft,
  formatWhole,
  newDraft,
  updatePayload,
  type BarangErrors,
  type BarangFailure,
  type BarangForm as BarangFormValues,
  type OpenBranch,
} from "@/app/lib/barang-view";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import { formatRange, type ProductRow } from "@/app/lib/inventaris-view";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";

export interface BarangFormProps {
  /** Branches that can get a start stock; null while the table is still loading. */
  branches: OpenBranch[] | null;
  /** The table could not be loaded, so the branches are unknown. */
  loadError: boolean;
  onRetry: () => void;
  /** Names already in use, offered while typing. */
  categories: string[];
  suppliers: string[];
  save: SaveBarang;
  onSaved: (productId: string, mode: "new" | "edit") => void;
  onClose: () => void;
}

interface BarangFormInternalProps extends BarangFormProps, PanelFrame {
  draft: BarangFormDraft;
}

type Message = { kind: "unchanged" } | { kind: "error"; failure: BarangFailure; sku: string; holder: string } | null;

/** What is typed so far, kept in `BarangPanel`. */
export function useBarangDraft(row: ProductRow | null) {
  const [start] = useState(() => (row ? editDraft(row) : newDraft(DEFAULT_INVENTORY_UNIT)));
  const [form, setForm] = useState<BarangFormValues>(start.initial);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  return { row, start, form, setForm, showErrors, setShowErrors, busy, setBusy, message, setMessage };
}

export type BarangFormDraft = ReturnType<typeof useBarangDraft>;

type TextField = Exclude<keyof BarangFormValues, "stock" | "unit">;

/**
 * The product form (SPEC 4.6). The cost price is what the owner types, never a
 * share of the selling price, and an empty one stays "belum diisi". Start stock
 * is asked only for branches that do not have the product yet; the rest changes
 * through Pergerakan stok.
 */
export function BarangForm({
  branches,
  loadError,
  onRetry,
  categories,
  suppliers,
  save,
  onSaved,
  onClose,
  draft,
  inDialog,
  titleId,
}: BarangFormInternalProps) {
  const { t } = useTranslation();
  const { row, start, form, setForm, showErrors, setShowErrors, busy, setBusy, message, setMessage } = draft;
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement & HTMLParagraphElement>(null);
  // Counts refused submits, so the first wrong field gets the focus each time.
  const [refused, setRefused] = useState(0);

  useEffect(() => {
    if (refused > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refused]);
  // Simpan is at the bottom of a long form and the message at its top.
  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  const isEdit = draft.start.mode === "edit";
  const errors: BarangErrors = showErrors ? barangFormErrors(start, form) : {};
  const fieldId = (name: string) => `${titleId}-${name}`;
  const units: string[] = INVENTORY_UNITS.some((unit) => unit === start.initial.unit)
    ? [...INVENTORY_UNITS]
    : [start.initial.unit, ...INVENTORY_UNITS];
  const setText = (field: TextField) => (value: string) => setForm((current) => ({ ...current, [field]: value }));
  /** "48000" becomes "48.000" when the field is left. */
  const tidy = (field: "price" | "cost") => () =>
    setForm((current) => ({ ...current, [field]: formatWhole(current[field]) }));
  const required = (field: "sku" | "name" | "category") => (errors[field] ? t("inventaris.form.required") : null);
  const wrongNumber = (field: string) => (errors[field] === "invalid" ? t("inventaris.form.number") : null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    setShowErrors(true);
    if (Object.keys(barangFormErrors(start, form)).length > 0) {
      setRefused((current) => current + 1);
      return;
    }
    // A branch may have gained the product meanwhile: only branches still on the form count.
    const listed = new Set((branches ?? []).map((branch) => String(branch.storeNbr)));
    const sent = {
      ...form,
      stock: Object.fromEntries(Object.entries(form.stock).filter(([storeNbr]) => listed.has(storeNbr))),
    };
    const changes = row ? updatePayload(start, sent) : null;
    if (changes && Object.keys(changes).length === 0) {
      setMessage({ kind: "unchanged" });
      return;
    }
    setBusy(true);
    const result = await save(
      row && changes
        ? { mode: "edit", productId: row.id, payload: changes }
        : { mode: "new", payload: createPayload(sent) },
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({
        kind: "error",
        failure: result.failure,
        sku: sent.sku.trim(),
        holder: result.holder ?? t("inventaris.form.other_product"),
      });
      return;
    }
    onSaved(result.product.id, start.mode);
  };

  return (
    <>
      <PanelHead
        title={t(isEdit ? "inventaris.edit" : "inventaris.new")}
        onClose={onClose}
        takesFocus
        inDialog={inDialog}
        titleId={titleId}
      >
        {row ? (
          <PanelMeta>
            <span className={INVENTARIS.panelSku}>{row.sku}</span> · {row.name}
          </PanelMeta>
        ) : null}
      </PanelHead>

      {message?.kind === "error" ? (
        <ErrorNote ref={messageRef} tabIndex={-1}>
          {t(`inventaris.save_error.${message.failure}`, { sku: message.sku, product: message.holder })}
        </ErrorNote>
      ) : message ? (
        <p ref={messageRef} tabIndex={-1} role="alert" className={cn(PENGGUNA.readonly, "m-0 outline-none")}>
          {t("inventaris.form.unchanged")}
        </p>
      ) : null}

      {!branches ? (
        loadError ? (
          <ErrorNote onRetry={onRetry}>{t("inventaris.form.branches_error")}</ErrorNote>
        ) : (
          <div role="status" aria-label={t("inventaris.loading")} className="flex flex-col gap-3">
            {[0, 1, 2].map((line) => (
              <Skeleton key={line} aria-hidden="true" className="h-12 w-full" />
            ))}
          </div>
        )
      ) : (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className={PENGGUNA.form} aria-labelledby={titleId}>
          <TextField
            id={fieldId("name")}
            label={t("inventaris.form.name")}
            value={form.name}
            onChange={setText("name")}
            error={required("name")}
            maxLength={BARANG_RULES.maxName}
          />
          {isEdit ? null : (
            <TextField
              id={fieldId("sku")}
              label={t("inventaris.form.sku")}
              value={form.sku}
              onChange={setText("sku")}
              error={required("sku")}
              help={t("inventaris.form.sku_help")}
              maxLength={BARANG_RULES.maxSku}
              className="font-mono"
            />
          )}
          <TextField
            id={fieldId("barcode")}
            label={t("inventaris.form.barcode")}
            value={form.barcode}
            onChange={setText("barcode")}
            error={errors.barcode ? t("inventaris.form.barcode_invalid") : null}
            help={t("inventaris.form.barcode_help")}
            maxLength={BARANG_RULES.maxBarcode}
            className="font-mono"
            // A scanner ends with Enter, which would save a half-filled form.
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
          <div className={INVENTARIS.formPair}>
            <TextField
              id={fieldId("category")}
              label={t("inventaris.form.category")}
              value={form.category}
              onChange={setText("category")}
              error={required("category")}
              maxLength={BARANG_RULES.maxCategory}
              list={fieldId("categories")}
            />
            <datalist id={fieldId("categories")}>
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
            <SelectField
              id={fieldId("unit")}
              label={t("inventaris.form.unit")}
              value={form.unit}
              onChange={(unit) => setForm((current) => ({ ...current, unit }))}
            >
              {units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </SelectField>
          </div>

          <div className={INVENTARIS.formPair}>
            <TextField
              id={fieldId("price")}
              label={t("inventaris.form.price")}
              value={form.price}
              onChange={setText("price")}
              onBlur={tidy("price")}
              error={errors.price ? t("inventaris.form.price_invalid") : null}
              inputMode="numeric"
            />
            <TextField
              id={fieldId("cost")}
              label={t("inventaris.form.cost")}
              value={form.cost}
              onChange={setText("cost")}
              onBlur={tidy("cost")}
              error={wrongNumber("cost")}
              help={t("inventaris.form.cost_help")}
              inputMode="numeric"
            />
          </div>
          <TextField
            id={fieldId("supplier")}
            label={t("inventaris.form.supplier")}
            value={form.supplier}
            onChange={setText("supplier")}
            maxLength={BARANG_RULES.maxName}
            list={fieldId("suppliers")}
          />
          <datalist id={fieldId("suppliers")}>
            {suppliers.map((supplier) => (
              <option key={supplier} value={supplier} />
            ))}
          </datalist>
          <TextField
            id={fieldId("pack")}
            label={t("inventaris.form.pack")}
            value={form.pack}
            onChange={setText("pack")}
            error={errors.pack ? t("inventaris.form.pack_invalid") : null}
            help={t("inventaris.form.pack_help")}
            inputMode="numeric"
          />

          <div>
            <div className={INVENTARIS.formPair}>
              <TextField
                id={fieldId("min")}
                label={t("inventaris.form.min")}
                value={form.min}
                onChange={setText("min")}
                error={wrongNumber("min")}
                inputMode="numeric"
              />
              <TextField
                id={fieldId("reorder")}
                label={t("inventaris.form.reorder")}
                value={form.reorder}
                onChange={setText("reorder")}
                error={errors.reorder === "below_min" ? t("inventaris.form.reorder_below") : wrongNumber("reorder")}
                inputMode="numeric"
              />
            </div>
            <p className={PENGGUNA.fieldHelp}>
              {start.limitsDiffer && row?.minRange && row.reorderRange
                ? t("inventaris.form.limits_differ", {
                    min: formatRange(row.minRange),
                    reorder: formatRange(row.reorderRange),
                  })
                : t("inventaris.form.limits_help")}
            </p>
          </div>

          {branches.length > 0 ? (
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className={cn(PENGGUNA.label, "p-0")}>{t("inventaris.form.stock")}</legend>
              <p className={cn(PENGGUNA.fieldHelp, "mt-0")}>{t("inventaris.form.stock_help")}</p>
              <ul className={INVENTARIS.branchList}>
                {branches.map((branch) => {
                  const id = fieldId(`stock-${branch.storeNbr}`);
                  const error = wrongNumber(`stock-${branch.storeNbr}`);
                  return (
                    <li key={branch.storeNbr} className={INVENTARIS.branchRow}>
                      <label htmlFor={id} className={INVENTARIS.branchName}>
                        {branch.name}
                        {error ? (
                          <span id={`${id}-error`} className="block text-caption text-danger-text">
                            {error}
                          </span>
                        ) : null}
                      </label>
                      <span className={INVENTARIS.startStock}>
                        <Input
                          id={id}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={form.stock[branch.storeNbr] ?? ""}
                          onChange={(event) =>
                            setForm((current) => ({
                              ...current,
                              stock: { ...current.stock, [branch.storeNbr]: event.target.value },
                            }))
                          }
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? `${id}-error` : undefined}
                          className="text-right tabular-nums"
                        />
                        <span className="w-8 shrink-0 text-small text-text-secondary">{form.unit}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ) : null}

          <div className={PENGGUNA.formActions}>
            <Button variant="outline" size="lg" disabled={busy} onClick={onClose}>
              {t("inventaris.form.cancel")}
            </Button>
            <Button type="submit" size="lg" disabled={busy}>
              {t(busy ? "inventaris.form.saving" : "inventaris.form.save")}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

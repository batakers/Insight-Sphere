"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { Check, ChevronDown, Minus, Plus, X } from "lucide-react";
import type { InventarisMatrixState } from "@/app/hooks/useInventarisMatrix";
import type { RecordMovement, TransferDestinationsState } from "@/app/hooks/usePergerakanData";
import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import type { StockMovementItem, TransferDestination } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import {
  branchStock,
  emptyMovementForm,
  GERAK_RULES,
  movementFormErrors,
  movementPayload,
  parseQuantity,
  pickProduct,
  productMatches,
  RECORD_KINDS,
  stepQuantity,
  stockAfterSave,
  type MovementFailure,
  type MovementForm,
} from "@/app/lib/pergerakan-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { amountLabel } from "./gerak-text";
import { ProductPicker } from "./ProductPicker";

export interface RecordFormProps {
  /** Products and stock per branch, the same data as Inventaris. */
  stock: Pick<InventarisMatrixState, "matrix" | "isError" | "isRetrying" | "retry">;
  /** Where a transfer of the chosen item can go. */
  destinations: TransferDestinationsState;
  /** The signed-in account; the server records this name itself. */
  recorder: string;
  /** Today in WIB: a record always gets the server's time. */
  today: string;
  record: RecordMovement;
  onSaved: (item: StockMovementItem) => void;
  onClose: () => void;
}

interface RecordFormInternalProps extends RecordFormProps {
  draft: RecordDraft;
  /** Inside the sheet the heading is the dialog title. */
  inDialog: boolean;
  titleId: string;
}

type Message = { kind: "done"; text: string } | { kind: "error"; failure: MovementFailure; product: string; unit: string | null } | null;

interface TransferTargetProps {
  id: string;
  state: TransferDestinationsState;
  value: TransferDestination | null;
  unit: string | null;
  error: boolean;
  onPick: (storeNbr: number | null) => void;
}

/** "Ke": the other branches that sell the item, with its stock there. */
function TransferTarget({ id, state, value, unit, error, onPick }: TransferTargetProps) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={GERAK.label}>
        {t("gerak.form.to")}
      </label>
      <div className={GERAK.selectField}>
        <select
          id={id}
          value={value ? String(value.store_nbr) : ""}
          disabled={!state.branches?.length}
          onChange={(event) => onPick(event.target.value ? Number(event.target.value) : null)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          className={GERAK.selectInput}
        >
          <option value="">{t("gerak.form.choose_branch")}</option>
          {(state.branches ?? []).map((option) => (
            <option key={option.store_nbr} value={String(option.store_nbr)}>
              {option.name}
            </option>
          ))}
        </select>
        <ChevronDown className={GERAK.selectInputIcon} aria-hidden="true" />
      </div>
      <p id={`${id}-help`} className={error ? GERAK.fieldError : GERAK.fieldHelp}>
        {state.isError ? (
          <button type="button" onClick={state.retry} className="underline">
            {t("gerak.form.to_error")}
          </button>
        ) : state.branches?.length === 0 ? (
          t("gerak.form.to_none")
        ) : error ? (
          t("gerak.form.to_required")
        ) : value ? (
          t("gerak.form.stock_now", { stock: amountLabel(value.current_stock, unit) })
        ) : null}
      </p>
    </div>
  );
}

/**
 * What is typed so far. It lives in `RecordPanel`, because turning a tablet
 * swaps the sheet for the docked panel and mounts this form again.
 */
export function useRecordDraft(initialForm: MovementForm) {
  const [form, setForm] = useState(initialForm);
  // One id per record: pressing Simpan again after a lost answer counts once on the server.
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  return { form, setForm, clientId, setClientId, showErrors, setShowErrors, busy, setBusy, message, setMessage };
}

export type RecordDraft = ReturnType<typeof useRecordDraft>;

/**
 * "Catat pergerakan" (board, right panel): Masuk, Transfer, Pemakaian, or
 * Rusak, the product, the branch (two for a transfer), how many, and why. The success line shows the stock the
 * server answered with, never the preview.
 */
export function RecordForm({
  stock,
  destinations,
  draft,
  recorder,
  today,
  record,
  onSaved,
  onClose,
  inDialog,
  titleId,
}: RecordFormInternalProps) {
  const { t, lang } = useTranslation();
  const { form, setForm, clientId, setClientId, showErrors, setShowErrors, busy, setBusy, message, setMessage } = draft;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The sheet moves the focus itself; the docked panel starts at its title.
  useEffect(() => {
    if (!inDialog) headingRef.current?.focus();
  }, [inDialog]);

  const { matrix } = stock;
  const branches = matrix ? branchStock(matrix, form.productId) : [];
  const branch = branches.find((option) => option.storeNbr === form.storeNbr) ?? null;
  const transfer = form.kind === "transfer";
  const target = destinations.branches?.find((option) => option.store_nbr === form.toStore) ?? null;
  const product = matrix ? productMatches(matrix, "").find((entry) => entry.id === form.productId) : undefined;
  const unit = product?.unit ?? null;
  const quantity = parseQuantity(form.quantity);
  const preview = stockAfterSave(form.kind, branch?.current ?? null, quantity);
  const errors = showErrors ? movementFormErrors(form) : {};
  const fieldId = (name: string) => `${titleId}-${name}`;

  // The message above the fields stays until the next Simpan: taking it away
  // while someone fills the form moves every field under their finger.
  const edit = (patch: Partial<MovementForm>) => setForm((current) => ({ ...current, ...patch }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const payload = movementPayload(form, clientId);
    setShowErrors(true);
    if (!payload) return;
    setBusy(true);
    setMessage(null);
    const result = await record(payload);
    setBusy(false);
    if (!result.ok) {
      setMessage({ kind: "error", failure: result.failure, product: product?.name ?? "", unit });
      // That id belongs to a saved record, so the next one needs its own.
      if (result.failure.code === "already_saved") setClientId(crypto.randomUUID());
      return;
    }
    const saved = result.data;
    setMessage({
      kind: "done",
      text:
        result.data.stock_after == null
          ? t("gerak.done.plain")
          : saved.other_branch_name != null && saved.other_stock_after != null
            ? t("gerak.done.transfer", {
                product: saved.product_name,
                from: saved.branch_name,
                left: amountLabel(result.data.stock_after, null),
                to: saved.other_branch_name,
                stock: amountLabel(saved.other_stock_after, saved.product_unit),
              })
            : t("gerak.done.stock", {
                product: saved.product_name,
                branch: saved.branch_name,
                stock: amountLabel(result.data.stock_after, saved.product_unit),
              }),
    });
    setClientId(crypto.randomUUID());
    setShowErrors(false);
    setForm((current) => ({ ...emptyMovementForm(current.storeNbr), kind: current.kind }));
    onSaved(saved);
  };

  const heading = (
    <h2
      ref={headingRef}
      tabIndex={-1}
      {...(inDialog ? {} : { id: titleId })}
      className={cn(GERAK.panelTitle, "outline-none")}
    >
      {t("gerak.record")}
    </h2>
  );

  return (
    <>
      <div className={GERAK.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={GERAK.panelMeta}>
            {t("gerak.form.by", { date: formatFactsDate(`${today}T12:00:00+07:00`, lang), name: recorder })}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("gerak.form.close")} className={GERAK.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      {message?.kind === "done" ? (
        <p role="status" className={cn(GERAK.saved, "m-0")}>
          <span aria-hidden="true" className={GERAK.savedIcon}>
            <Check className={SIZE.iconSm} />
          </span>
          {message.text}
        </p>
      ) : null}
      {message?.kind === "error" ? (
        <p role="alert" className={cn(GERAK.formError, "m-0")}>
          {message.failure.code === "not_enough"
            ? t("gerak.error.not_enough", {
                product: message.product,
                stock: amountLabel(message.failure.available, message.unit),
              })
            : t(`gerak.error.${message.failure.code}`)}
        </p>
      ) : null}

      {!matrix ? (
        stock.isError ? (
          <div role="alert" className={GERAK.formError}>
            <span className="min-w-0 flex-1">{t("gerak.form.stock_error")}</span>
            <button type="button" onClick={stock.retry} disabled={stock.isRetrying} className={GERAK.outlineButton}>
              {t("gerak.form.retry")}
            </button>
          </div>
        ) : (
          <div role="status" aria-label={t("gerak.form.stock_loading")} className="flex flex-col gap-3">
            {[0, 1, 2].map((row) => (
              <span key={row} aria-hidden="true" className={cn(GERAK.skeletonBlock, "h-12 w-full")} />
            ))}
          </div>
        )
      ) : (
        <form noValidate onSubmit={handleSubmit} className={GERAK.form} aria-labelledby={titleId}>
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className={cn(GERAK.label, "p-0")}>{t("gerak.form.kind")}</legend>
            <div className={GERAK.kinds}>
              {RECORD_KINDS.map((kind) => (
                <label key={kind} className={GERAK.kind}>
                  <input
                    type="radio"
                    name={fieldId("kind")}
                    value={kind}
                    checked={form.kind === kind}
                    onChange={() => edit({ kind })}
                    className="sr-only"
                  />
                  {t(`gerak.kind.${kind}`)}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor={fieldId("product")} className={GERAK.label}>
              {t("gerak.form.product")}
            </label>
            <ProductPicker
              id={fieldId("product")}
              matrix={matrix}
              value={form.productId}
              error={errors.productId ? t("gerak.form.product_required") : null}
              onPick={(productId) => setForm((current) => pickProduct(current, matrix, productId))}
            />
          </div>

          {form.productId ? (
            <div className={transfer ? GERAK.pair : undefined}>
              <div className="min-w-0">
                <label htmlFor={fieldId("branch")} className={GERAK.label}>
                  {t(transfer ? "gerak.form.from" : "gerak.form.branch")}
                </label>
                {matrix.branches.length === 1 && branch ? (
                  <p id={fieldId("branch")} className={cn(GERAK.readonly, "m-0")}>
                    {branch.name}
                  </p>
                ) : (
                  <div className={GERAK.selectField}>
                    <select
                      id={fieldId("branch")}
                      value={form.storeNbr == null ? "" : String(form.storeNbr)}
                      onChange={(event) =>
                        edit({ storeNbr: event.target.value ? Number(event.target.value) : null, toStore: null })
                      }
                      aria-invalid={errors.storeNbr ? true : undefined}
                      aria-describedby={errors.storeNbr ? fieldId("branch-error") : undefined}
                      className={GERAK.selectInput}
                    >
                      <option value="">{t("gerak.form.choose_branch")}</option>
                      {branches.map((option) => (
                        <option key={option.storeNbr} value={String(option.storeNbr)}>
                          {option.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className={GERAK.selectInputIcon} aria-hidden="true" />
                  </div>
                )}
                {errors.storeNbr ? (
                  <p id={fieldId("branch-error")} className={GERAK.fieldError}>
                    {t("gerak.form.branch_required")}
                  </p>
                ) : branch ? (
                  <p className={GERAK.fieldHelp}>
                    {t("gerak.form.stock_now", { stock: amountLabel(branch.current, unit) })}
                  </p>
                ) : null}
              </div>
              {transfer && branch ? (
                <TransferTarget
                  id={fieldId("target")}
                  state={destinations}
                  value={target}
                  unit={unit}
                  error={errors.toStore != null}
                  onPick={(toStore) => edit({ toStore })}
                />
              ) : null}
            </div>
          ) : null}

          <div>
            <label htmlFor={fieldId("quantity")} className={GERAK.label}>
              {t("gerak.form.quantity")}
            </label>
            <div className={GERAK.stepper}>
              <button
                type="button"
                aria-label={t("gerak.form.less")}
                disabled={(quantity ?? 0) <= 1}
                onClick={() => edit({ quantity: stepQuantity(form.quantity, -1) })}
                className={cn(GERAK.close, "disabled:opacity-50")}
              >
                <Minus className={SIZE.iconMd} aria-hidden="true" />
              </button>
              <span className={GERAK.stepperValue}>
                <input
                  id={fieldId("quantity")}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={9}
                  value={form.quantity}
                  onChange={(event) => edit({ quantity: event.target.value })}
                  aria-invalid={errors.quantity ? true : undefined}
                  aria-describedby={errors.quantity ? fieldId("quantity-error") : undefined}
                  className={GERAK.stepperInput}
                />
                <span className={GERAK.stepperUnit}>{unit}</span>
              </span>
              <button
                type="button"
                aria-label={t("gerak.form.more")}
                onClick={() => edit({ quantity: stepQuantity(form.quantity, 1) })}
                className={GERAK.close}
              >
                <Plus className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </div>
            {errors.quantity ? (
              <p id={fieldId("quantity-error")} className={GERAK.fieldError}>
                {t("gerak.form.quantity_invalid")}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor={fieldId("note")} className={GERAK.label}>
              {t("gerak.form.note")}
            </label>
            <input
              id={fieldId("note")}
              type="text"
              autoComplete="off"
              maxLength={GERAK_RULES.maxNote}
              value={form.note}
              onChange={(event) => edit({ note: event.target.value })}
              aria-invalid={errors.note ? true : undefined}
              aria-describedby={errors.note ? fieldId("note-error") : fieldId("note-help")}
              className={GERAK.input}
            />
            {errors.note ? (
              <p id={fieldId("note-error")} className={GERAK.fieldError}>
                {t(errors.note === "too_long" ? "gerak.form.note_too_long" : "gerak.form.note_required")}
              </p>
            ) : (
              <p id={fieldId("note-help")} className={GERAK.fieldHelp}>
                {t(`gerak.form.note_${form.kind}`)}
              </p>
            )}
          </div>

          {branch && quantity != null && preview ? (
            <div className={GERAK.preview}>
              <span className={GERAK.previewLabel}>{t("gerak.form.after")}</span>
              {preview.enough ? (
                <span className={cn(GERAK.previewValue, "text-right")}>
                  {t("gerak.form.after_value", {
                    branch: branch.name,
                    from: amountLabel(branch.current, null),
                    to: amountLabel(preview.value, unit),
                  })}
                  {transfer && target ? (
                    <span className="block">
                      {t("gerak.form.after_value", {
                        branch: target.name,
                        from: amountLabel(target.current_stock, null),
                        to: amountLabel(target.current_stock + quantity, unit),
                      })}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className={cn(GERAK.previewValue, GERAK.previewShort)}>{t("gerak.form.after_short")}</span>
              )}
            </div>
          ) : null}

          <div className={GERAK.formActions}>
            <button type="button" disabled={busy} onClick={onClose} className={GERAK.actionButton}>
              {t("gerak.form.cancel")}
            </button>
            <button type="submit" disabled={busy} className={GERAK.primaryButton}>
              {busy ? t("gerak.form.saving") : t(transfer ? "gerak.form.save_transfer" : "gerak.form.save")}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

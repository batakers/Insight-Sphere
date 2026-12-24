"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { Field, FieldNote, ReadonlyField, SelectField, TextField } from "@/app/components/ui/field";
import { Label } from "@/app/components/ui/label";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Stepper } from "@/app/components/ui/stepper";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import type { InventarisMatrixState } from "@/app/hooks/useInventarisMatrix";
import type { RecordMovement, TransferDestinationsState } from "@/app/hooks/usePergerakanData";
import { useRefusedForm } from "@/app/hooks/useRefusedForm";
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
import { cn } from "@/app/lib/utils";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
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

interface RecordFormInternalProps extends RecordFormProps, PanelFrame {
  draft: RecordDraft;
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
  const note = state.isError ? (
    <Button variant="link" onClick={state.retry} className="px-0 text-caption">
      {t("gerak.form.to_error")}
    </Button>
  ) : state.branches?.length === 0 ? (
    t("gerak.form.to_none")
  ) : error ? (
    t("gerak.form.to_required")
  ) : value ? (
    t("gerak.form.stock_now", { stock: amountLabel(value.current_stock, unit) })
  ) : null;
  return (
    <SelectField
      id={id}
      label={t("gerak.form.to")}
      error={error ? note : null}
      help={note}
      value={value ? String(value.store_nbr) : ""}
      disabled={!state.branches?.length}
      onChange={(next) => onPick(next ? Number(next) : null)}
    >
      <option value="">{t("gerak.form.choose_branch")}</option>
      {(state.branches ?? []).map((option) => (
        <option key={option.store_nbr} value={String(option.store_nbr)}>
          {option.name}
        </option>
      ))}
    </SelectField>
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

  const { formRef, refuse } = useRefusedForm();
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const payload = movementPayload(form, clientId);
    setShowErrors(true);
    setMessage(null);
    if (!payload) return refuse();
    setBusy(true);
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

  return (
    <>
      <PanelHead title={t("gerak.record")} onClose={onClose} takesFocus inDialog={inDialog} titleId={titleId}>
        <PanelMeta>
          {t("gerak.form.by", { date: formatFactsDate(`${today}T12:00:00+07:00`, lang), name: recorder })}
        </PanelMeta>
      </PanelHead>

      {message?.kind === "done" ? <SavedNote>{message.text}</SavedNote> : null}
      {message?.kind === "error" ? (
        <ErrorNote>
          {message.failure.code === "not_enough"
            ? t("gerak.error.not_enough", {
                product: message.product,
                stock: amountLabel(message.failure.available, message.unit),
              })
            : t(`gerak.error.${message.failure.code}`)}
        </ErrorNote>
      ) : null}

      {!matrix ? (
        stock.isError ? (
          <ErrorNote onRetry={stock.retry} retrying={stock.isRetrying}>
            {t("gerak.form.stock_error")}
          </ErrorNote>
        ) : (
          <div role="status" aria-label={t("gerak.form.stock_loading")} className="flex flex-col gap-3">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} aria-hidden="true" className="h-12 w-full" />
            ))}
          </div>
        )
      ) : (
        <form ref={formRef} noValidate onSubmit={handleSubmit} className={GERAK.form} aria-labelledby={titleId}>
          <div className="min-w-0">
            <span className={GERAK.label}>{t("gerak.form.kind")}</span>
            <ToggleGroup aria-label={t("gerak.form.kind")} value={form.kind} onValueChange={(kind) => edit({ kind })}>
              {RECORD_KINDS.map((kind) => (
                <ToggleGroupItem key={kind} value={kind} className="px-1">
                  {t(`gerak.kind.${kind}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <Field>
            <Label htmlFor={fieldId("product")}>{t("gerak.form.product")}</Label>
            <ProductPicker
              id={fieldId("product")}
              matrix={matrix}
              value={form.productId}
              error={errors.productId ? t("gerak.form.product_required") : null}
              onPick={(productId) => setForm((current) => pickProduct(current, matrix, productId))}
            />
          </Field>

          {form.productId ? (
            <div className={transfer ? GERAK.pair : undefined}>
              {matrix.branches.length === 1 && branch ? (
                <ReadonlyField
                  label={t(transfer ? "gerak.form.from" : "gerak.form.branch")}
                  help={t("gerak.form.stock_now", { stock: amountLabel(branch.current, unit) })}
                >
                  {branch.name}
                </ReadonlyField>
              ) : (
                <SelectField
                  id={fieldId("branch")}
                  label={t(transfer ? "gerak.form.from" : "gerak.form.branch")}
                  error={errors.storeNbr ? t("gerak.form.branch_required") : null}
                  help={branch ? t("gerak.form.stock_now", { stock: amountLabel(branch.current, unit) }) : null}
                  value={form.storeNbr == null ? "" : String(form.storeNbr)}
                  onChange={(next) => edit({ storeNbr: next ? Number(next) : null, toStore: null })}
                >
                  <option value="">{t("gerak.form.choose_branch")}</option>
                  {branches.map((option) => (
                    <option key={option.storeNbr} value={String(option.storeNbr)}>
                      {option.name}
                    </option>
                  ))}
                </SelectField>
              )}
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

          <Field>
            <Label htmlFor={fieldId("quantity")}>{t("gerak.form.quantity")}</Label>
            <Stepper
              id={fieldId("quantity")}
              value={form.quantity}
              onChange={(next) => edit({ quantity: next })}
              unit={unit}
              onStep={(direction) => edit({ quantity: stepQuantity(form.quantity, direction) })}
              canStepDown={(quantity ?? 0) > 1}
              lessLabel={t("gerak.form.less")}
              moreLabel={t("gerak.form.more")}
              aria-invalid={errors.quantity ? true : undefined}
              aria-describedby={errors.quantity ? `${fieldId("quantity")}-note` : undefined}
            />
            <FieldNote id={fieldId("quantity")} error={errors.quantity ? t("gerak.form.quantity_invalid") : null} />
          </Field>

          <TextField
            id={fieldId("note")}
            label={t("gerak.form.note")}
            error={
              errors.note ? t(errors.note === "too_long" ? "gerak.form.note_too_long" : "gerak.form.note_required") : null
            }
            help={t(`gerak.form.note_${form.kind}`)}
            maxLength={GERAK_RULES.maxNote}
            value={form.note}
            onChange={(note) => edit({ note })}
          />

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
            <Button variant="outline" size="lg" disabled={busy} onClick={onClose}>
              {t("gerak.form.cancel")}
            </Button>
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? t("gerak.form.saving") : t(transfer ? "gerak.form.save_transfer" : "gerak.form.save")}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

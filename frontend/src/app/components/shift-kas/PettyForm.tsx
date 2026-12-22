"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { Check, ChevronDown, X } from "lucide-react";
import type { ShiftActions } from "@/app/hooks/useShift";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { GERAK } from "@/app/lib/pergerakan-ui";
import {
  emptyPettyForm,
  nextRupiah,
  parseRupiah,
  PETTY_TYPES,
  pettyErrors,
  pettyPayload,
  SHIFT_LIMITS,
  type PettyForm as PettyFields,
  type ShiftFailure,
} from "@/app/lib/shift-cash";
import type { ShiftRow } from "@/app/lib/shift-kas-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel } from "./shift-text";

export interface PettyFormProps {
  /** The shifts whose drawer the money can go to: open ones only. */
  shifts: ShiftRow[];
  record: ShiftActions["recordPetty"];
  onClose: () => void;
}

interface PettyFormInternalProps extends PettyFormProps {
  draft: PettyDraft;
  /** Inside the sheet the heading is the dialog title. */
  inDialog: boolean;
  titleId: string;
}

/**
 * What is typed so far. It lives in `PettyPanel`, because turning a tablet
 * swaps the sheet for the docked panel and mounts this form again.
 */
export function usePettyDraft(initialShift: string | null) {
  const [form, setForm] = useState<PettyFields>(() => emptyPettyForm(initialShift));
  // One id per record: pressing Simpan again after a lost answer counts once on the server.
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | ShiftFailure | null>(null);
  return { form, setForm, clientId, setClientId, showErrors, setShowErrors, busy, setBusy, message, setMessage };
}

export type PettyDraft = ReturnType<typeof usePettyDraft>;

/** "Catat kas kecil": money that leaves or enters a drawer without a sale (SPEC 4.3). */
export function PettyForm({ shifts, record, onClose, draft, inDialog, titleId }: PettyFormInternalProps) {
  const { t } = useTranslation();
  const { form, setForm, clientId, setClientId, showErrors, setShowErrors, busy, setBusy, message, setMessage } = draft;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The sheet moves the focus itself; the docked panel starts at its title.
  useEffect(() => {
    if (!inDialog) headingRef.current?.focus();
  }, [inDialog]);

  // The chosen shift can be closed while someone types: then it has to be chosen again.
  const shift = shifts.find((row) => row.id === form.sessionId) ?? null;
  const current: PettyFields = { ...form, sessionId: shift?.id ?? null };
  const errors = showErrors ? pettyErrors(current) : {};
  const amount = parseRupiah(form.amount);
  const fieldId = (name: string) => `${titleId}-${name}`;
  const shiftLabel = (row: ShiftRow) =>
    `${cashierLabel(t, row)} · ${branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })}`;
  const edit = (patch: Partial<PettyFields>) => setForm((old) => ({ ...old, ...patch }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const payload = pettyPayload(current, clientId);
    setShowErrors(true);
    if (!payload) return;
    setBusy(true);
    setMessage(null);
    const answer = await record(payload);
    setBusy(false);
    if (!answer.ok) {
      setMessage(answer.failure);
      // That id belongs to a saved record, so the next one needs its own.
      if (answer.failure === "already_saved") setClientId(crypto.randomUUID());
      return;
    }
    setMessage("saved");
    setClientId(crypto.randomUUID());
    setShowErrors(false);
    setForm((old) => ({ ...emptyPettyForm(old.sessionId), type: old.type }));
  };

  const heading = (
    <h2
      ref={headingRef}
      tabIndex={-1}
      {...(inDialog ? {} : { id: titleId })}
      className={cn(GERAK.panelTitle, "outline-none")}
    >
      {t("shiftkas.petty.add")}
    </h2>
  );

  return (
    <>
      <div className={GERAK.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={GERAK.panelMeta}>{t("shiftkas.petty.form.help")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("shiftkas.petty.form.close")} className={GERAK.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      {message === "saved" ? (
        <p role="status" className={cn(GERAK.saved, "m-0")}>
          <span aria-hidden="true" className={GERAK.savedIcon}>
            <Check className={SIZE.iconSm} />
          </span>
          {t("shiftkas.petty.form.saved")}
        </p>
      ) : message ? (
        <p role="alert" className={cn(GERAK.formError, "m-0")}>
          {t(`shift.error.${message}`)}
        </p>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className={GERAK.form} aria-labelledby={titleId}>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={cn(GERAK.label, "p-0")}>{t("shiftkas.petty.form.type")}</legend>
          <div className={GERAK.kinds}>
            {PETTY_TYPES.map((type) => (
              <label key={type} className={GERAK.kind}>
                <input
                  type="radio"
                  name={fieldId("type")}
                  value={type}
                  checked={form.type === type}
                  onChange={() => edit({ type })}
                  className="sr-only"
                />
                {t(`shiftkas.petty.type.${type}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor={fieldId("shift")} className={GERAK.label}>
            {t("shiftkas.petty.form.shift")}
          </label>
          {shifts.length === 1 && shift ? (
            <p id={fieldId("shift")} className={cn(GERAK.readonly, "m-0")}>
              {shiftLabel(shift)}
            </p>
          ) : (
            <div className={GERAK.selectField}>
              <select
                id={fieldId("shift")}
                value={shift?.id ?? ""}
                onChange={(event) => edit({ sessionId: event.target.value || null })}
                aria-invalid={errors.sessionId ? true : undefined}
                aria-describedby={errors.sessionId ? fieldId("shift-error") : undefined}
                className={GERAK.selectInput}
              >
                <option value="">{t("shiftkas.petty.form.choose_shift")}</option>
                {shifts.map((row) => (
                  <option key={row.id} value={row.id}>
                    {shiftLabel(row)}
                  </option>
                ))}
              </select>
              <ChevronDown className={GERAK.selectInputIcon} aria-hidden="true" />
            </div>
          )}
          {errors.sessionId ? (
            <p id={fieldId("shift-error")} className={GERAK.fieldError}>
              {t("shiftkas.petty.form.shift_required")}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={fieldId("amount")} className={GERAK.label}>
            {t("shiftkas.petty.form.amount")}
          </label>
          <input
            id={fieldId("amount")}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={amount == null ? "" : formatNumber(amount)}
            onChange={(event) => edit({ amount: nextRupiah(form.amount, event.target.value) })}
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? fieldId("amount-error") : undefined}
            className={cn(GERAK.input, "tabular-nums")}
          />
          {errors.amount ? (
            <p id={fieldId("amount-error")} className={GERAK.fieldError}>
              {t("shiftkas.petty.form.amount_required")}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={fieldId("description")} className={GERAK.label}>
            {t("shiftkas.petty.purpose")}
          </label>
          <input
            id={fieldId("description")}
            type="text"
            autoComplete="off"
            maxLength={SHIFT_LIMITS.maxDescription}
            value={form.description}
            onChange={(event) => edit({ description: event.target.value })}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={fieldId(errors.description ? "description-error" : "description-help")}
            className={GERAK.input}
          />
          {errors.description ? (
            <p id={fieldId("description-error")} className={GERAK.fieldError}>
              {t("shiftkas.petty.form.description_required")}
            </p>
          ) : (
            <p id={fieldId("description-help")} className={GERAK.fieldHelp}>
              {t("shiftkas.petty.form.description_help")}
            </p>
          )}
        </div>

        <div className={GERAK.formActions}>
          <button type="button" disabled={busy} onClick={onClose} className={GERAK.actionButton}>
            {t("shiftkas.petty.form.cancel")}
          </button>
          <button type="submit" disabled={busy} className={GERAK.primaryButton}>
            {busy ? t("shiftkas.petty.form.saving") : t("shiftkas.petty.form.save")}
          </button>
        </div>
      </form>
    </>
  );
}

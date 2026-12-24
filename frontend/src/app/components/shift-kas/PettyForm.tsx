"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { SelectField, TextField } from "@/app/components/ui/field";
import { Label } from "@/app/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { ShiftActions } from "@/app/hooks/useShift";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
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
import { cn } from "@/app/lib/utils";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { branchLabel, cashierLabel } from "./shift-text";

export interface PettyFormProps {
  /** The shifts whose drawer the money can go to: open ones only. */
  shifts: ShiftRow[];
  record: ShiftActions["recordPetty"];
  onClose: () => void;
}

interface PettyFormInternalProps extends PettyFormProps, PanelFrame {
  draft: PettyDraft;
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

  return (
    <>
      <PanelHead title={t("shiftkas.petty.add")} onClose={onClose} takesFocus inDialog={inDialog} titleId={titleId}>
        <PanelMeta>{t("shiftkas.petty.form.help")}</PanelMeta>
      </PanelHead>

      {message === "saved" ? (
        <SavedNote>{t("shiftkas.petty.form.saved")}</SavedNote>
      ) : message ? (
        <ErrorNote>{t(`shift.error.${message}`)}</ErrorNote>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className={SHIFT_KAS.form} aria-labelledby={titleId}>
        <div className="min-w-0">
          <span className={SHIFT_KAS.label}>{t("shiftkas.petty.form.type")}</span>
          <ToggleGroup
            aria-label={t("shiftkas.petty.form.type")}
            value={form.type}
            onValueChange={(type) => edit({ type })}
          >
            {PETTY_TYPES.map((type) => (
              <ToggleGroupItem key={type} value={type}>
                {t(`shiftkas.petty.type.${type}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {shifts.length === 1 && shift ? (
          <div>
            <Label>{t("shiftkas.petty.form.shift")}</Label>
            <p className={cn(SHIFT_KAS.readonly, "m-0")}>{shiftLabel(shift)}</p>
          </div>
        ) : (
          <SelectField
            id={fieldId("shift")}
            label={t("shiftkas.petty.form.shift")}
            error={errors.sessionId ? t("shiftkas.petty.form.shift_required") : null}
            value={shift?.id ?? ""}
            onChange={(sessionId) => edit({ sessionId: sessionId || null })}
          >
            <option value="">{t("shiftkas.petty.form.choose_shift")}</option>
            {shifts.map((row) => (
              <option key={row.id} value={row.id}>
                {shiftLabel(row)}
              </option>
            ))}
          </SelectField>
        )}

        <TextField
          id={fieldId("amount")}
          label={t("shiftkas.petty.form.amount")}
          error={errors.amount ? t("shiftkas.petty.form.amount_required") : null}
          inputMode="numeric"
          value={amount == null ? "" : formatNumber(amount)}
          onChange={(value) => edit({ amount: nextRupiah(form.amount, value) })}
        />
        <TextField
          id={fieldId("description")}
          label={t("shiftkas.petty.purpose")}
          error={errors.description ? t("shiftkas.petty.form.description_required") : null}
          help={t("shiftkas.petty.form.description_help")}
          maxLength={SHIFT_LIMITS.maxDescription}
          value={form.description}
          onChange={(description) => edit({ description })}
        />

        <div className={SHIFT_KAS.formActions}>
          <Button variant="outline" size="lg" disabled={busy} onClick={onClose}>
            {t("shiftkas.petty.form.cancel")}
          </Button>
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? t("shiftkas.petty.form.saving") : t("shiftkas.petty.form.save")}
          </Button>
        </div>
      </form>
    </>
  );
}

"use client";

import { useReducer, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { PinChecks } from "@/app/components/auth/PinChecks";
import { PinField } from "@/app/components/auth/PinField";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  SUBMIT_IDLE,
  canSubmitChangePin,
  changePinChecks,
  classifyChangePinError,
  isCompleteCode,
  sanitizePin,
  submitReducer,
} from "@/app/lib/profil-view";
import { newPinChecks } from "@/app/lib/sign-in";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { ErrorNote } from "../Notes";
import { ProfilSheet } from "./ProfilSheet";
import { TwoFactorCodeField } from "./TwoFactorCodeField";

interface ChangePinSheetProps {
  /** Admin or owner: the new PIN needs 6 digits. */
  fullAccess: boolean;
  /** The server then asks for a code too. */
  twoFactorEnabled: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    current_pin: string;
    code?: string;
    new_pin: string;
  }) => Promise<ActionResult<{ message: string }>>;
  /** Called only after the server saved the new PIN. */
  onChanged: () => void;
}

const FORM_ID = "profil-change-pin";

/**
 * Ganti PIN (papan Profil, baris PIN): PIN sekarang, lalu PIN baru dua kali,
 * dengan keyboard angka, lewat `/api/auth/change-password`.
 * Menggantikan form "Ganti Password" lama yang meminta 8 karakter.
 */
export function ChangePinSheet({
  fullAccess,
  twoFactorEnabled,
  onClose,
  onSubmit,
  onChanged,
}: ChangePinSheetProps) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, dispatch] = useReducer(submitReducer, SUBMIT_IDLE);
  const submitting = state.status === "submitting";
  const checks = changePinChecks(current, next, confirm);
  const rules = newPinChecks(next, confirm, fullAccess);
  const confirmed = !twoFactorEnabled || isCompleteCode(code, "totp") || isCompleteCode(code, "backup");
  const ready = canSubmitChangePin(current, next, confirm) && rules.length && rules.strong && confirmed;
  const errorId = state.error ? `${FORM_ID}-error` : undefined;

  const change = (setter: (value: string) => void) => (value: string) => {
    setter(sanitizePin(value));
    dispatch({ type: "edited" });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || submitting) return;
    dispatch({ type: "submitted" });
    const result = await onSubmit({ current_pin: current, new_pin: next, ...(twoFactorEnabled ? { code } : {}) });
    if (result.ok) {
      dispatch({ type: "confirmed" });
      onChanged();
      return;
    }
    dispatch({ type: "rejected", error: classifyChangePinError(result.failure, twoFactorEnabled) });
  };

  const checklist = [
    { done: rules.length, label: t(fullAccess ? "auth.newpin.check_six" : "profil.pin.check_length") },
    { done: rules.strong, label: t("auth.newpin.check_strong") },
    { done: checks.match, label: t("profil.pin.check_match") },
    { done: checks.differs, label: t("profil.pin.check_differs") },
  ];

  return (
    <ProfilSheet
      title={t("profil.pin.title")}
      meta={t("profil.pin.subtitle")}
      onClose={onClose}
      dismissible={!submitting}
      initialFocusId="profil-pin-current"
      footer={
        <>
          <Button variant="outline" size="lg" onClick={onClose} disabled={submitting}>
            {t("profil.cancel")}
          </Button>
          <Button
            type="submit"
            size="lg"
            form={FORM_ID}
            disabled={!ready}
            busy={submitting}
            busyLabel={t("profil.saving")}
          >
            {t("profil.pin.save")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <PinField
          id="profil-pin-current"
          label={t("profil.pin.current")}
          value={current}
          onChange={change(setCurrent)}
          autoComplete="current-password"
          invalid={state.error === "wrong_current_pin" || state.error === "reauth_failed"}
          describedBy={errorId}
          disabled={submitting}
        />
        {twoFactorEnabled ? (
          <TwoFactorCodeField
            value={code}
            onChange={(value) => {
              setCode(value);
              dispatch({ type: "edited" });
            }}
            invalid={state.error === "reauth_failed"}
            describedBy={errorId}
            disabled={submitting}
          />
        ) : null}
        <PinField
          id="profil-pin-new"
          label={t("profil.pin.new")}
          value={next}
          onChange={change(setNext)}
          autoComplete="new-password"
          describedBy={errorId}
          disabled={submitting}
        />
        <PinField
          id="profil-pin-confirm"
          label={t("profil.pin.confirm")}
          value={confirm}
          onChange={change(setConfirm)}
          autoComplete="new-password"
          invalid={confirm.length > 0 && !checks.match}
          describedBy={errorId}
          disabled={submitting}
        />

        <PinChecks label={t("profil.pin.checks")} items={checklist} />

        <div className={PROFIL.box}>{t("profil.session.others_out")}</div>

        {state.error ? <ErrorNote id={errorId}>{t(`profil.error.${state.error}`)}</ErrorNote> : null}
      </form>
    </ProfilSheet>
  );
}

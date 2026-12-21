"use client";

import { useReducer, useState, type FormEvent } from "react";
import { useTranslation } from "@/app/i18n";
import { PinField } from "@/app/components/auth/PinField";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  BACKUP_CODE_LENGTH,
  SUBMIT_IDLE,
  TOTP_CODE_LENGTH,
  canDisableTwoFactor,
  classifyDisableError,
  sanitizeCode,
  sanitizePin,
  submitReducer,
  type CodeMode,
} from "@/app/lib/profil-view";
import { cn } from "@/app/lib/utils";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { FormError } from "./ProfilStates";
import { ProfilSheet } from "./ProfilSheet";

interface TwoFactorDisableSheetProps {
  onClose: () => void;
  onSubmit: (payload: { pin: string; code: string }) => Promise<ActionResult<{ message: string }>>;
  /** Called only after the server turned 2FA off. */
  onDisabled: () => void;
}

const FORM_ID = "profil-twofa-off";

/**
 * Matikan verifikasi 2 langkah lewat `/api/auth/2fa/disable`: PIN dan satu
 * kode, dari aplikasi (6 angka) atau kode cadangan (8 karakter).
 */
export function TwoFactorDisableSheet({ onClose, onSubmit, onDisabled }: TwoFactorDisableSheetProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<CodeMode>("totp");
  const [state, dispatch] = useReducer(submitReducer, SUBMIT_IDLE);
  const submitting = state.status === "submitting";
  const ready = canDisableTwoFactor(pin, code, mode);
  const errorId = state.error ? `${FORM_ID}-error` : undefined;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || submitting) return;
    dispatch({ type: "submitted" });
    const result = await onSubmit({ pin, code });
    if (result.ok) {
      dispatch({ type: "confirmed" });
      onDisabled();
      return;
    }
    dispatch({ type: "rejected", error: classifyDisableError(result.failure) });
  };

  const toggleMode = () => {
    setMode((value) => (value === "totp" ? "backup" : "totp"));
    setCode("");
    dispatch({ type: "edited" });
  };

  return (
    <ProfilSheet
      title={t("profil.twofa_off.title")}
      meta={t("profil.twofa_off.subtitle")}
      onClose={onClose}
      dismissible={!submitting}
      initialFocusId="profil-twofa-off-pin"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className={PROFIL.secondaryButton}>
            {t("profil.cancel")}
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={!ready || submitting}
            aria-busy={submitting}
            className={PROFIL.primaryButton}
          >
            {submitting ? t("profil.saving") : t("profil.twofa_off.submit")}
          </button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <PinField
          id="profil-twofa-off-pin"
          label={t("profil.twofa_off.pin")}
          value={pin}
          onChange={(value) => {
            setPin(sanitizePin(value));
            dispatch({ type: "edited" });
          }}
          autoComplete="current-password"
          invalid={state.error === "wrong_pin"}
          describedBy={errorId}
          disabled={submitting}
        />

        {mode === "totp" ? (
          <PinField
            id="profil-twofa-off-code"
            label={t("profil.twofa_off.code")}
            value={code}
            onChange={(value) => {
              setCode(value);
              dispatch({ type: "edited" });
            }}
            autoComplete="one-time-code"
            masked={false}
            boxes={TOTP_CODE_LENGTH}
            sanitize={(raw) => sanitizeCode(raw, "totp")}
            invalid={state.error === "wrong_code"}
            describedBy={errorId}
            disabled={submitting}
          />
        ) : (
          <div>
            <label htmlFor="profil-twofa-off-backup" className={PROFIL.label}>
              {t("profil.twofa_off.backup")}
            </label>
            <input
              id="profil-twofa-off-backup"
              type="text"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={BACKUP_CODE_LENGTH}
              value={code}
              onChange={(event) => {
                setCode(sanitizeCode(event.target.value, "backup"));
                dispatch({ type: "edited" });
              }}
              aria-invalid={state.error === "wrong_code" ? true : undefined}
              aria-describedby={errorId}
              disabled={submitting}
              className={cn(PROFIL.input, "font-mono tracking-widest uppercase")}
            />
          </div>
        )}

        <button type="button" onClick={toggleMode} disabled={submitting} className={PROFIL.linkButton}>
          {mode === "totp" ? t("profil.twofa_off.use_backup") : t("profil.twofa_off.use_app")}
        </button>

        <div className={PROFIL.box}>
          {t("profil.twofa_off.note")} {t("profil.session.others_out")}
        </div>

        {state.error ? <FormError id={errorId}>{t(`profil.error.${state.error}`)}</FormError> : null}
      </form>
    </ProfilSheet>
  );
}

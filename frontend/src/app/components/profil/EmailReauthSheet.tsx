"use client";

import { useState, type FormEvent } from "react";
import { useTranslation } from "@/app/i18n";
import { PinField } from "@/app/components/auth/PinField";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  BACKUP_CODE_LENGTH,
  TOTP_CODE_LENGTH,
  canConfirmReauth,
  sanitizeCode,
  sanitizePin,
  type CodeMode,
  type ProfilErrorCode,
} from "@/app/lib/profil-view";
import { cn } from "@/app/lib/utils";
import { FormError } from "./ProfilStates";
import { ProfilSheet } from "./ProfilSheet";

interface EmailReauthSheetProps {
  /** The new address, or null when the email is being removed. */
  newEmail: string | null;
  /** The account already has an address, which gets a notice after the change. */
  hasOldEmail: boolean;
  twoFactorEnabled: boolean;
  submitting: boolean;
  /** The last failed save (PIN or code wrong, email taken, offline, ...). */
  error: ProfilErrorCode | null;
  onClose: () => void;
  /** Saves the data diri with the PIN (and code); the card shows "tersimpan" after the server answers. */
  onConfirm: (credentials: { current_pin: string; code?: string }) => void;
}

const FORM_ID = "profil-email-reauth";

/**
 * Konfirmasi ganti email (review keamanan R9): PIN sekarang, ditambah kode
 * dari aplikasi atau kode cadangan kalau 2FA aktif, sebelum `PATCH /auth/me`.
 * Tanpa ini, pencuri sesi bisa mengganti email lalu memakai Lupa PIN. PIN dan
 * kode hanya ada di state lembar ini dan hilang saat lembar ditutup.
 */
export function EmailReauthSheet({
  newEmail,
  hasOldEmail,
  twoFactorEnabled,
  submitting,
  error,
  onClose,
  onConfirm,
}: EmailReauthSheetProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<CodeMode>("totp");
  const ready = canConfirmReauth(pin, code, twoFactorEnabled);
  const errorId = error ? `${FORM_ID}-error` : undefined;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || submitting) return;
    onConfirm(twoFactorEnabled ? { current_pin: pin, code } : { current_pin: pin });
  };

  return (
    <ProfilSheet
      title={t("profil.reauth.title")}
      meta={twoFactorEnabled ? t("profil.reauth.subtitle_2fa") : t("profil.reauth.subtitle")}
      onClose={onClose}
      dismissible={!submitting}
      initialFocusId="profil-reauth-pin"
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
            {submitting ? t("profil.saving") : t("profil.reauth.submit")}
          </button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className={PROFIL.box}>
          {newEmail ? t("profil.reauth.new_email", { email: newEmail }) : t("profil.reauth.removed")}
          {hasOldEmail ? ` ${t("profil.reauth.note")}` : null}
        </div>

        <PinField
          id="profil-reauth-pin"
          label={t("profil.reauth.pin")}
          value={pin}
          onChange={(value) => setPin(sanitizePin(value))}
          autoComplete="current-password"
          invalid={error === "reauth_failed"}
          describedBy={errorId}
          disabled={submitting}
        />

        {twoFactorEnabled ? (
          <>
            {mode === "totp" ? (
              <PinField
                id="profil-reauth-code"
                label={t("profil.twofa_off.code")}
                value={code}
                onChange={setCode}
                autoComplete="one-time-code"
                masked={false}
                boxes={TOTP_CODE_LENGTH}
                sanitize={(raw) => sanitizeCode(raw, "totp")}
                invalid={error === "reauth_failed"}
                describedBy={errorId}
                disabled={submitting}
              />
            ) : (
              <div>
                <label htmlFor="profil-reauth-backup" className={PROFIL.label}>
                  {t("profil.twofa_off.backup")}
                </label>
                <input
                  id="profil-reauth-backup"
                  type="text"
                  autoComplete="one-time-code"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={BACKUP_CODE_LENGTH}
                  value={code}
                  onChange={(event) => setCode(sanitizeCode(event.target.value, "backup"))}
                  aria-invalid={error === "reauth_failed" ? true : undefined}
                  aria-describedby={errorId}
                  disabled={submitting}
                  className={cn(PROFIL.input, "font-mono tracking-widest uppercase")}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setMode((value) => (value === "totp" ? "backup" : "totp"));
                setCode("");
              }}
              disabled={submitting}
              className={PROFIL.linkButton}
            >
              {mode === "totp" ? t("profil.twofa_off.use_backup") : t("profil.twofa_off.use_app")}
            </button>
          </>
        ) : null}

        {error ? <FormError id={errorId}>{t(`profil.error.${error}`)}</FormError> : null}
      </form>
    </ProfilSheet>
  );
}

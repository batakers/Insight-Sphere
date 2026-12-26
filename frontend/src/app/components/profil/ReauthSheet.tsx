"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/app/components/ui/button";
import { TextField } from "@/app/components/ui/field";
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
} from "@/app/lib/profil-view";
import { ErrorNote } from "../Notes";
import { ProfilSheet } from "./ProfilSheet";

export interface ReauthCredentials {
  current_pin: string;
  code?: string;
}

export interface ReauthSheetProps {
  title: string;
  /** What happens after the PIN is accepted. */
  children: ReactNode;
  submitLabel: string;
  twoFactorEnabled: boolean;
  submitting: boolean;
  /** The last failed try, in words. */
  error: string | null;
  /** The PIN or the code was wrong, so their fields are marked. */
  refused: boolean;
  onClose: () => void;
  onConfirm: (credentials: ReauthCredentials) => void;
}

const FORM_ID = "reauth";

/**
 * PIN sekarang, ditambah kode dari aplikasi atau kode cadangan kalau 2FA aktif,
 * sebelum sesuatu yang bisa dipakai mengambil alih akun: ganti email, dan
 * memberi hak pemilik atau admin. Layar yang ditinggal terbuka saja tidak
 * cukup. PIN dan kode hanya ada di state lembar ini dan hilang saat ditutup.
 */
export function ReauthSheet({
  title,
  children,
  submitLabel,
  twoFactorEnabled,
  submitting,
  error,
  refused,
  onClose,
  onConfirm,
}: ReauthSheetProps) {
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
      title={title}
      meta={twoFactorEnabled ? t("profil.reauth.subtitle_2fa") : t("profil.reauth.subtitle")}
      onClose={onClose}
      dismissible={!submitting}
      initialFocusId="reauth-pin"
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
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className={PROFIL.box}>
          {children}
        </div>

        <PinField
          id="reauth-pin"
          label={t("profil.reauth.pin")}
          value={pin}
          onChange={(value) => setPin(sanitizePin(value))}
          autoComplete="current-password"
          invalid={refused}
          describedBy={errorId}
          disabled={submitting}
        />

        {twoFactorEnabled ? (
          <>
            {mode === "totp" ? (
              <PinField
                id="reauth-code"
                label={t("profil.twofa_off.code")}
                value={code}
                onChange={setCode}
                autoComplete="one-time-code"
                masked={false}
                boxes={TOTP_CODE_LENGTH}
                sanitize={(raw) => sanitizeCode(raw, "totp")}
                invalid={refused}
                describedBy={errorId}
                disabled={submitting}
              />
            ) : (
              <TextField
                id="reauth-backup"
                label={t("profil.twofa_off.backup")}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={BACKUP_CODE_LENGTH}
                value={code}
                onChange={(value) => setCode(sanitizeCode(value, "backup"))}
                aria-invalid={refused || undefined}
                aria-describedby={errorId}
                disabled={submitting}
                className="font-mono tracking-widest uppercase"
              />
            )}
            <Button
              variant="link"
              onClick={() => {
                setMode((value) => (value === "totp" ? "backup" : "totp"));
                setCode("");
              }}
              disabled={submitting}
              className="self-start"
            >
              {mode === "totp" ? t("profil.twofa_off.use_backup") : t("profil.twofa_off.use_app")}
            </Button>
          </>
        ) : null}

        {error ? <ErrorNote id={errorId}>{error}</ErrorNote> : null}
      </form>
    </ProfilSheet>
  );
}

"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { PinField } from "@/app/components/auth/PinField";
import { PROFIL } from "@/app/lib/profil-ui";
import { canConfirmReauth, sanitizePin } from "@/app/lib/profil-view";
import { ErrorNote } from "../Notes";
import { ProfilSheet } from "./ProfilSheet";
import { TwoFactorCodeField } from "./TwoFactorCodeField";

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
 * semua hal yang menyangkut akun pemilik atau admin. Layar yang ditinggal terbuka saja tidak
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
          <TwoFactorCodeField
            value={code}
            onChange={setCode}
            invalid={refused}
            describedBy={errorId}
            disabled={submitting}
          />
        ) : null}

        {error ? <ErrorNote id={errorId}>{error}</ErrorNote> : null}
      </form>
    </ProfilSheet>
  );
}

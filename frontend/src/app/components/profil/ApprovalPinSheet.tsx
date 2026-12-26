"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { PinChecks } from "@/app/components/auth/PinChecks";
import { PinField } from "@/app/components/auth/PinField";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { PROFIL } from "@/app/lib/profil-ui";
import { classifyApprovalPinError, sanitizePin, type ProfilErrorCode } from "@/app/lib/profil-view";
import { canSaveNewPin, newPinChecks } from "@/app/lib/sign-in";
import { ErrorNote } from "../Notes";
import { ProfilSheet } from "./ProfilSheet";
import { ReauthSheet } from "./ReauthSheet";

interface ApprovalPinSheetProps {
  twoFactorEnabled: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    new_pin: string;
    current_pin: string;
    code?: string;
  }) => Promise<ActionResult<{ message: string }>>;
  /** Called only after the server saved it. */
  onSaved: () => void;
}

const FORM_ID = "profil-approval-pin";
/** Mistakes in the new PIN itself; the rest belongs to the confirmation. */
const NEW_PIN_ERRORS: readonly ProfilErrorCode[] = ["pin_easy", "pin_reused", "invalid_pin"];

/**
 * PIN persetujuan (SPEC 4.1): yang diketik atasan di layar kasir untuk diskon
 * dan refund. Dua langkah: PIN barunya dua kali, lalu PIN masuk (dan kode 2FA)
 * supaya layar yang ditinggal terbuka tidak cukup untuk membuatnya. Browser
 * tidak ditawari menyimpannya: itu akan menimpa PIN masuk yang tersimpan.
 */
export function ApprovalPinSheet({ twoFactorEnabled, onClose, onSubmit, onSaved }: ApprovalPinSheetProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ProfilErrorCode | null>(null);
  const checks = newPinChecks(pin, confirm, true);
  const ready = canSaveNewPin(pin, confirm, true);

  if (confirming) {
    return (
      <ReauthSheet
        title={t("profil.approval.confirm_title")}
        submitLabel={t("profil.approval.save")}
        twoFactorEnabled={twoFactorEnabled}
        submitting={submitting}
        error={error ? t(`profil.error.${error}`) : null}
        refused={error === "reauth_failed"}
        onClose={onClose}
        onConfirm={async (credentials) => {
          setSubmitting(true);
          setError(null);
          const result = await onSubmit({ new_pin: pin, ...credentials });
          setSubmitting(false);
          if (result.ok) {
            onSaved();
            return;
          }
          const code = classifyApprovalPinError(result.failure);
          setError(code);
          if (NEW_PIN_ERRORS.includes(code)) setConfirming(false);
        }}
      >
        {t("profil.approval.confirm_note")}
      </ReauthSheet>
    );
  }

  const errorId = error ? `${FORM_ID}-error` : undefined;
  const change = (setter: (value: string) => void) => (value: string) => {
    setter(sanitizePin(value));
    setError(null);
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ready) setConfirming(true);
  };

  return (
    <ProfilSheet
      title={t("profil.approval.title")}
      meta={t("profil.approval.subtitle")}
      onClose={onClose}
      dismissible
      initialFocusId="profil-approval-new"
      footer={
        <>
          <Button variant="outline" size="lg" onClick={onClose}>
            {t("profil.cancel")}
          </Button>
          <Button type="submit" size="lg" form={FORM_ID} disabled={!ready}>
            {t("profil.twofa.next")}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <PinField
          id="profil-approval-new"
          label={t("profil.approval.new")}
          value={pin}
          onChange={change(setPin)}
          autoComplete="one-time-code"
          invalid={error !== null}
          describedBy={errorId}
        />
        <PinField
          id="profil-approval-confirm"
          label={t("profil.approval.confirm")}
          value={confirm}
          onChange={change(setConfirm)}
          autoComplete="one-time-code"
          invalid={confirm.length > 0 && !checks.match}
          describedBy={errorId}
        />
        <PinChecks
          label={t("profil.pin.checks")}
          items={[
            { done: checks.length, label: t("auth.newpin.check_six") },
            { done: checks.strong, label: t("auth.newpin.check_strong") },
            { done: checks.match, label: t("auth.newpin.check_match") },
          ]}
        />
        <div className={PROFIL.box}>{t("profil.approval.note")}</div>
        {error ? <ErrorNote id={errorId}>{t(`profil.error.${error}`)}</ErrorNote> : null}
      </form>
    </ProfilSheet>
  );
}

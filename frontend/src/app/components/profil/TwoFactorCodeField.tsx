"use client";

import { useState } from "react";
import { Button } from "@/app/components/ui/button";
import { TextField } from "@/app/components/ui/field";
import { useTranslation } from "@/app/i18n";
import { PinField } from "@/app/components/auth/PinField";
import { BACKUP_CODE_LENGTH, TOTP_CODE_LENGTH, sanitizeCode, type CodeMode } from "@/app/lib/profil-view";

interface TwoFactorCodeFieldProps {
  value: string;
  onChange: (code: string) => void;
  /** The last code was refused. */
  invalid: boolean;
  describedBy: string | undefined;
  disabled: boolean;
}

/** Kode 6 angka dari aplikasi, atau kode cadangan, di lembar yang meminta PIN lagi. */
export function TwoFactorCodeField({ value, onChange, invalid, describedBy, disabled }: TwoFactorCodeFieldProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<CodeMode>("totp");
  return (
    <>
      {mode === "totp" ? (
        <PinField
          id="reauth-code"
          label={t("profil.twofa_off.code")}
          value={value}
          onChange={onChange}
          autoComplete="one-time-code"
          masked={false}
          boxes={TOTP_CODE_LENGTH}
          sanitize={(raw) => sanitizeCode(raw, "totp")}
          invalid={invalid}
          describedBy={describedBy}
          disabled={disabled}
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
          value={value}
          onChange={(raw) => onChange(sanitizeCode(raw, "backup"))}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          className="font-mono tracking-widest uppercase"
        />
      )}
      <Button
        variant="link"
        onClick={() => {
          setMode((current) => (current === "totp" ? "backup" : "totp"));
          onChange("");
        }}
        disabled={disabled}
        className="self-start"
      >
        {mode === "totp" ? t("profil.twofa_off.use_backup") : t("profil.twofa_off.use_app")}
      </Button>
    </>
  );
}

"use client";

import type { FormEvent, ReactNode, Ref } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { AuthNotice } from "@/app/components/auth/AuthNotice";
import { PinField } from "@/app/components/auth/PinField";
import { TextField } from "@/app/components/auth/TextField";
import { AUTH } from "@/app/lib/auth-screen";
import {
  BACKUP_CODE_LENGTH,
  TOTP_CODE_LENGTH,
  sanitizeTwoFactorCode,
  type TwoFactorCodeMode,
} from "@/app/lib/sign-in";

const ERROR_ID = "signin-error";

/* -------------------------------------------------------------------------
 * Langkah 1: username dan PIN (papan Masuk)
 * -----------------------------------------------------------------------*/

interface CredentialsFormProps {
  /** null sampai server menjawab, atau kalau nama toko belum diisi. */
  storeName: string | null;
  /** Di antara judul dan formulir: keadaan server dan tombol demo. */
  aboveForm?: ReactNode;
  username: string;
  onUsernameChange: (value: string) => void;
  pin: string;
  onPinChange: (value: string) => void;
  submitting: boolean;
  /** Translated error, or null. */
  error: string | null;
  /** Which field the error is about, for aria-invalid. */
  errorField: "username" | "pin" | "both" | null;
  onSubmit: () => void;
  pinRef?: Ref<HTMLInputElement>;
  usernameRef?: Ref<HTMLInputElement>;
}

export function CredentialsForm({
  storeName,
  aboveForm,
  username,
  onUsernameChange,
  pin,
  onPinChange,
  submitting,
  error,
  errorField,
  onSubmit,
  pinRef,
  usernameRef,
}: CredentialsFormProps) {
  const { t } = useTranslation();
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const describedBy = error ? ERROR_ID : undefined;

  return (
    <>
      <div>
        <h1 className={AUTH.title}>{t("auth.signin.title")}</h1>
        <p className={AUTH.subtitle}>{storeName ? t("auth.signin.subtitle_store", { store: storeName }) : t("auth.signin.subtitle")}</p>
      </div>

      {aboveForm}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
        <TextField
          id="signin-username"
          label={t("auth.signin.username")}
          type="text"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          value={username}
          onChange={(event) => onUsernameChange(event.target.value)}
          invalid={errorField === "username" || errorField === "both"}
          describedBy={describedBy}
          inputRef={usernameRef}
          autoFocus={!username}
        />

        <PinField
          id="signin-pin"
          label={t("auth.signin.pin")}
          value={pin}
          onChange={onPinChange}
          autoComplete="current-password"
          hint={t("auth.signin.pin_hint")}
          invalid={errorField === "pin" || errorField === "both"}
          describedBy={describedBy}
          inputRef={pinRef}
          autoFocus={Boolean(username)}
        />

        {error && (
          <AuthNotice tone="danger" id={ERROR_ID}>
            {error}
          </AuthNotice>
        )}

        <button type="submit" className={AUTH.primary} disabled={submitting}>
          {submitting && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {submitting ? t("auth.signin.submitting") : t("auth.signin.submit")}
        </button>
      </form>

      <div className={AUTH.linkRow}>
        <Link href="/login/forgot-password" className={AUTH.link}>
          {t("auth.signin.forgot_link")}
        </Link>
      </div>

      <p className={AUTH.info}>{t("auth.signin.new_staff")}</p>
    </>
  );
}

/* -------------------------------------------------------------------------
 * Langkah 2: kode 2FA (papan Masuk2FA)
 * -----------------------------------------------------------------------*/

interface TwoFactorFormProps {
  username: string;
  mode: TwoFactorCodeMode;
  code: string;
  onCodeChange: (value: string) => void;
  submitting: boolean;
  error: string | null;
  /** Remaining time, already formatted ("4.12"). */
  countdown: string;
  onSubmit: () => void;
  onToggleMode: () => void;
  onSwitchAccount: () => void;
  codeRef?: Ref<HTMLInputElement>;
}

export function TwoFactorForm({
  username,
  mode,
  code,
  onCodeChange,
  submitting,
  error,
  countdown,
  onSubmit,
  onToggleMode,
  onSwitchAccount,
  codeRef,
}: TwoFactorFormProps) {
  const { t } = useTranslation();
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const describedBy = error ? ERROR_ID : undefined;

  return (
    <>
      <button type="button" onClick={onSwitchAccount} className={AUTH.back}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("auth.twofa.switch_account")}
      </button>

      <div>
        <h1 className={AUTH.title}>{t("auth.twofa.title")}</h1>
        <p className={AUTH.subtitle}>
          {mode === "totp" ? t("auth.twofa.subtitle") : t("auth.twofa.subtitle_backup")}
        </p>
      </div>

      <span className={AUTH.account}>
        <span className={AUTH.accountAvatar} aria-hidden="true">
          {username.charAt(0)}
        </span>
        <span>
          <span className="sr-only">{t("auth.twofa.account_label")} </span>@{username}
        </span>
      </span>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
        {mode === "totp" ? (
          <PinField
            key="totp"
            id="twofa-code"
            label={t("auth.twofa.code_label")}
            value={code}
            onChange={onCodeChange}
            autoComplete="one-time-code"
            masked={false}
            boxes={TOTP_CODE_LENGTH}
            hint={t("auth.twofa.code_hint")}
            invalid={Boolean(error)}
            describedBy={describedBy}
            inputRef={codeRef}
            autoFocus
            sanitize={(raw) => sanitizeTwoFactorCode(raw, "totp")}
          />
        ) : (
          <TextField
            key="backup"
            id="twofa-backup"
            label={t("auth.twofa.backup_label")}
            hint={t("auth.twofa.backup_hint")}
            type="text"
            name="backup-code"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={BACKUP_CODE_LENGTH}
            value={code}
            onChange={(event) => onCodeChange(sanitizeTwoFactorCode(event.target.value, "backup"))}
            invalid={Boolean(error)}
            describedBy={describedBy}
            inputRef={codeRef}
            autoFocus
            inputClassName="font-mono tracking-widest"
          />
        )}

        {error && (
          <AuthNotice tone="danger" id={ERROR_ID}>
            {error}
          </AuthNotice>
        )}

        <button type="submit" className={AUTH.primary} disabled={submitting}>
          {submitting && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {submitting ? t("auth.twofa.submitting") : t("auth.twofa.submit")}
        </button>
      </form>

      <div className={AUTH.linkRow}>
        <button type="button" onClick={onToggleMode} className={AUTH.linkButton}>
          {mode === "totp" ? t("auth.twofa.use_backup") : t("auth.twofa.use_app")}
        </button>
        <span role="timer" aria-live="off" className={AUTH.meta}>
          {t("auth.twofa.time_left", { time: countdown })}
        </span>
      </div>

      <p className={AUTH.info}>{t("auth.twofa.lost_phone")}</p>
    </>
  );
}

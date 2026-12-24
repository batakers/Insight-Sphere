"use client";

import { useEffect, useRef, useState } from "react";
import { AuthScreen } from "@/app/components/auth/AuthScreen";
import { DemoSignIn } from "@/app/components/auth/DemoSignIn";
import { ServerNotice } from "@/app/components/auth/ServerNotice";
import { CredentialsForm, TwoFactorForm } from "@/app/components/auth/SignInForms";
import { useSignIn } from "@/app/hooks/useSignIn";
import { usePublicStore } from "@/app/hooks/usePublicStore";
import { useTranslation } from "@/app/i18n";
import {
  formatCountdown,
  isCompleteTwoFactorCode,
  isValidPin,
  normalizeUsername,
} from "@/app/lib/sign-in";

type LocalError = "username_required" | "pin_length" | "code_incomplete" | "backup_incomplete";

/**
 * Masuk (R3): satu halaman untuk semua peran, dengan username dan PIN 4–6
 * angka. Akun yang mengaktifkan 2FA lanjut ke langkah kode 6 angka (atau kode
 * cadangan) dengan sisa waktu 5 menit. Menggantikan pilihan portal
 * /login/select dan /login/[role].
 */
export default function LoginPage() {
  const { t, lang } = useTranslation();
  const store = usePublicStore();
  const { state, secondsLeft, submitCredentials, submitDemo, submitCode, toggleCodeMode, switchAccount } = useSignIn();

  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [localError, setLocalError] = useState<LocalError | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const step = state.step;
  const serverError = state.step === "signedIn" ? null : state.error;

  // A rejected PIN or code is cleared and focused again, so the next try
  // starts empty. The error stays visible (and announced) until the next edit.
  useEffect(() => {
    if (!serverError) return;
    if (step === "credentials") pinRef.current?.focus();
    if (step === "code") codeRef.current?.focus();
  }, [serverError, step]);

  const handleCredentials = () => {
    const cleanUsername = normalizeUsername(username);
    if (!cleanUsername) {
      setLocalError("username_required");
      usernameRef.current?.focus();
      return;
    }
    if (!isValidPin(pin)) {
      setLocalError("pin_length");
      pinRef.current?.focus();
      return;
    }
    setLocalError(null);
    const enteredPin = pin;
    setPin("");
    void submitCredentials(cleanUsername, enteredPin);
  };

  const handleCode = () => {
    if (state.step !== "code") return;
    if (!isCompleteTwoFactorCode(code, state.mode)) {
      setLocalError(state.mode === "totp" ? "code_incomplete" : "backup_incomplete");
      codeRef.current?.focus();
      return;
    }
    setLocalError(null);
    const enteredCode = code;
    setCode("");
    void submitCode(enteredCode);
  };

  const errorText = localError
    ? t(`auth.signin.error.${localError}`)
    : serverError === "wrong_code" && state.step === "code" && state.mode === "backup"
      ? t("auth.signin.error.wrong_backup")
      : serverError
        ? t(`auth.signin.error.${serverError}`)
      : null;

  if (state.step === "code") {
    return (
      <AuthScreen tagline={t("auth.twofa.tagline")}>
        <TwoFactorForm
          username={state.username}
          mode={state.mode}
          code={code}
          onCodeChange={(value) => {
            setCode(value);
            setLocalError(null);
          }}
          submitting={state.submitting}
          error={errorText}
          countdown={formatCountdown(secondsLeft, lang === "ID" ? "." : ":")}
          onSubmit={handleCode}
          onToggleMode={() => {
            setCode("");
            setLocalError(null);
            toggleCodeMode();
          }}
          onSwitchAccount={() => {
            setCode("");
            setUsername("");
            setLocalError(null);
            switchAccount();
          }}
          codeRef={codeRef}
        />
      </AuthScreen>
    );
  }

  const errorField =
    localError === "username_required"
      ? "username"
      : localError === "pin_length"
        ? "pin"
        : serverError === "invalid_credentials"
          ? "both"
          : null;

  const submitting = state.step === "signedIn" || state.submitting;

  return (
    <AuthScreen tagline={t("auth.signin.tagline")}>
      <CredentialsForm
        storeName={store.storeName}
        aboveForm={
          <>
            <ServerNotice state={store.server} />
            {store.isDemo && (
              <DemoSignIn
                submitting={submitting}
                onPick={(role) => {
                  setLocalError(null);
                  void submitDemo(role);
                }}
              />
            )}
          </>
        }
        username={username}
        onUsernameChange={(value) => {
          setUsername(value);
          setLocalError(null);
        }}
        pin={pin}
        onPinChange={(value) => {
          setPin(value);
          setLocalError(null);
        }}
        submitting={submitting}
        error={errorText}
        errorField={errorField}
        onSubmit={handleCredentials}
        pinRef={pinRef}
        usernameRef={usernameRef}
      />
    </AuthScreen>
  );
}

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SharpWords } from "@/app/components/motion/SharpWords";
import { Button } from "@/app/components/ui/button";
import { AuthNotice } from "@/app/components/auth/AuthNotice";
import { AuthScreen } from "@/app/components/auth/AuthScreen";
import { SubmitButton } from "@/app/components/auth/SubmitButton";
import { TextField } from "@/app/components/auth/TextField";
import { useTranslation } from "@/app/i18n";
import { describeAuthError, requestPinReset } from "@/app/lib/auth-client";
import { AUTH } from "@/app/lib/auth-screen";
import { LOGIN_PATH } from "@/app/lib/route-policy";
import { cn } from "@/app/lib/utils";
import {
  RESEND_COOLDOWN_SECONDS,
  classifyForgotPinError,
  formatCountdown,
  isLikelyEmail,
  secondsLeft,
  type ForgotPinErrorCode,
} from "@/app/lib/sign-in";

const ERROR_ID = "forgot-error";

/**
 * Lupa PIN (R3): kirim tautan atur PIN baru ke email akun lewat
 * `POST /auth/forgot-password`. Pesannya sama, terdaftar atau tidak, supaya
 * email tidak bisa ditebak. "Kirim ulang" aktif lagi setelah 60 detik.
 * Pegawai tanpa email diminta menghubungi admin atau pemilik.
 */
export default function ForgotPinPage() {
  const { t, lang } = useTranslation();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ForgotPinErrorCode | null>(null);
  /** Epoch ms when the server confirmed the request; null before. */
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const emailRef = useRef<HTMLInputElement>(null);

  const resendAt = sentAt === null ? null : sentAt + RESEND_COOLDOWN_SECONDS * 1000;
  const wait = resendAt === null ? 0 : secondsLeft(resendAt, now);

  useEffect(() => {
    if (resendAt === null) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAt) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendAt]);

  const send = async () => {
    if (!isLikelyEmail(email)) {
      setError("invalid_email");
      emailRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await requestPinReset({ email: email.trim() });
      const confirmedAt = Date.now();
      setNow(confirmedAt);
      setSentAt(confirmedAt);
    } catch (err) {
      setError(classifyForgotPinError(describeAuthError(err).status));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting || wait > 0) return;
    void send();
  };

  const sent = sentAt !== null;

  return (
    <AuthScreen tagline={t("auth.forgotpin.tagline")}>
      <Button asChild variant="link" className="self-start no-underline">
        <Link href={LOGIN_PATH}>
          <ArrowLeft aria-hidden="true" />
          {t("auth.forgotpin.back")}
        </Link>
      </Button>

      <div>
        <h1 className={AUTH.title}>
          <SharpWords text={t("auth.forgotpin.title")} />
        </h1>
        <p className={AUTH.subtitle}>{t("auth.forgotpin.subtitle")}</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
        <TextField
          id="forgot-email"
          label={t("auth.forgotpin.email")}
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder={t("auth.forgotpin.email_placeholder")}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
          invalid={error === "invalid_email"}
          describedBy={error ? ERROR_ID : undefined}
          inputRef={emailRef}
          autoFocus
        />

        {sent && (
          <AuthNotice tone="info" title={t("auth.forgotpin.sent_title")}>
            {t("auth.forgotpin.sent_body")}
          </AuthNotice>
        )}

        {error && (
          <AuthNotice tone="danger" id={ERROR_ID}>
            {t(`auth.forgotpin.error.${error}`)}
          </AuthNotice>
        )}

        {sent ? (
          <div className="flex flex-col gap-2">
            <SubmitButton
              variant="outline"
              busy={submitting}
              disabled={submitting || wait > 0}
              aria-describedby={wait > 0 ? "forgot-wait" : undefined}
            >
              {t("auth.forgotpin.resend")}
            </SubmitButton>
            {wait > 0 && (
              <p id="forgot-wait" className={cn(AUTH.hint, "mt-0 text-center tabular-nums")}>
                {t("auth.forgotpin.resend_wait", { time: formatCountdown(wait, lang === "ID" ? "." : ":") })}
              </p>
            )}
          </div>
        ) : (
          <SubmitButton busy={submitting} busyLabel={t("auth.forgotpin.sending")}>
            {t("auth.forgotpin.submit")}
          </SubmitButton>
        )}
      </form>

      <p className={AUTH.info}>{t("auth.forgotpin.no_email")}</p>
    </AuthScreen>
  );
}

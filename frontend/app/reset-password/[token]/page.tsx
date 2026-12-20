"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { AuthNotice } from "@/app/components/auth/AuthNotice";
import { AuthScreen } from "@/app/components/auth/AuthScreen";
import { PinField } from "@/app/components/auth/PinField";
import { useTranslation } from "@/app/i18n";
import { describeAuthError, resetPin } from "@/app/lib/auth-client";
import { AUTH } from "@/app/lib/auth-screen";
import { LOGIN_PATH } from "@/app/lib/route-policy";
import { canSaveNewPin, classifyResetPinError, newPinChecks, type ResetPinErrorCode } from "@/app/lib/sign-in";
import { cn } from "@/app/lib/utils";

const ERROR_ID = "newpin-error";
type NewPinError = ResetPinErrorCode | "not_ready";

/**
 * Atur PIN baru (R3): tujuan tautan di email Lupa PIN. PIN 4–6 angka dengan
 * ulangan, disimpan lewat `POST /auth/reset-password/{token}`. Pesan sukses
 * hanya tampil setelah server menyimpan. Tautan berlaku 1 jam dan sekali
 * pakai; belum ada API untuk membaca nama akun dan batas waktu tautan
 * sebelum disimpan, jadi keduanya belum tampil seperti di papan.
 */
export default function ResetPinPage() {
  const { t } = useTranslation();
  const params = useParams<{ token: string }>();
  const token = typeof params.token === "string" ? params.token : "";

  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<NewPinError | null>(null);
  const [saved, setSaved] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const checks = newPinChecks(pin, confirm);
  const linkProblem = error === "link_invalid" || error === "link_used" || error === "link_expired";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!canSaveNewPin(pin, confirm)) {
      setError("not_ready");
      (checks.length ? confirmRef : pinRef).current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await resetPin(token, { new_pin: pin });
      setPin("");
      setConfirm("");
      setSaved(true);
    } catch (err) {
      const { status, detail } = describeAuthError(err);
      setError(classifyResetPinError(status, detail));
    } finally {
      setSubmitting(false);
    }
  };

  if (saved) {
    return (
      <AuthScreen tagline={t("auth.newpin.tagline")}>
        <div>
          <h1 className={AUTH.title}>{t("auth.newpin.saved_title")}</h1>
          <p className={AUTH.subtitle}>{t("auth.newpin.saved_body")}</p>
        </div>
        <AuthNotice tone="success" title={t("auth.newpin.saved_notice")} />
        <Link href={LOGIN_PATH} className={AUTH.primary}>
          {t("auth.newpin.to_login")}
        </Link>
      </AuthScreen>
    );
  }

  const checkItem = (done: boolean, label: string) => (
    <li className={cn(AUTH.check, done ? AUTH.checkDone : AUTH.checkTodo)}>
      {done ? (
        <span className={AUTH.checkIconDone} aria-hidden="true">
          <Check className="size-2.75" strokeWidth={3} />
        </span>
      ) : (
        <span className={AUTH.checkIconTodo} aria-hidden="true" />
      )}
      {label}
      <span className="sr-only">{done ? t("auth.newpin.check_done") : t("auth.newpin.check_todo")}</span>
    </li>
  );

  return (
    <AuthScreen tagline={t("auth.newpin.tagline")}>
      <div>
        <h1 className={AUTH.title}>{t("auth.newpin.title")}</h1>
        <p className={AUTH.subtitle}>{t("auth.newpin.subtitle")}</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
        <PinField
          id="newpin-pin"
          label={t("auth.newpin.pin")}
          value={pin}
          onChange={(value) => {
            setPin(value);
            setError(null);
          }}
          autoComplete="new-password"
          invalid={error === "invalid_pin" || (error === "not_ready" && !checks.length)}
          describedBy={error ? ERROR_ID : undefined}
          inputRef={pinRef}
          autoFocus
        />
        <PinField
          id="newpin-confirm"
          label={t("auth.newpin.confirm")}
          value={confirm}
          onChange={(value) => {
            setConfirm(value);
            setError(null);
          }}
          autoComplete="new-password"
          invalid={error === "not_ready" && checks.length && !checks.match}
          describedBy={error ? ERROR_ID : undefined}
          inputRef={confirmRef}
        />

        <ul className={AUTH.checks} aria-label={t("auth.newpin.checks_label")}>
          {checkItem(checks.length, t("auth.newpin.check_length"))}
          {checkItem(checks.match, t("auth.newpin.check_match"))}
        </ul>

        {error && (
          <AuthNotice
            tone="danger"
            id={ERROR_ID}
            action={
              linkProblem ? (
                <Link href="/login/forgot-password" className={AUTH.noticeAction}>
                  {t("auth.newpin.new_link")}
                </Link>
              ) : undefined
            }
          >
            {t(`auth.newpin.error.${error}`)}
          </AuthNotice>
        )}

        <button type="submit" className={AUTH.primary} disabled={submitting}>
          {submitting && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {submitting ? t("auth.newpin.saving") : t("auth.newpin.submit")}
        </button>
      </form>

      <p className={AUTH.info}>{t("auth.newpin.keep_secret")}</p>
    </AuthScreen>
  );
}

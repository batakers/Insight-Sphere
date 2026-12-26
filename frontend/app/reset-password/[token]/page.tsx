"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { SharpWords } from "@/app/components/motion/SharpWords";
import { Button } from "@/app/components/ui/button";
import { AuthNotice } from "@/app/components/auth/AuthNotice";
import { AuthScreen } from "@/app/components/auth/AuthScreen";
import { PinChecks } from "@/app/components/auth/PinChecks";
import { PinField } from "@/app/components/auth/PinField";
import { SubmitButton } from "@/app/components/auth/SubmitButton";
import { useTranslation } from "@/app/i18n";
import { describeAuthError, resetPin } from "@/app/lib/auth-client";
import { AUTH } from "@/app/lib/auth-screen";
import { LOGIN_PATH } from "@/app/lib/route-policy";
import { canSaveNewPin, classifyResetPinError, newPinChecks, type ResetPinErrorCode } from "@/app/lib/sign-in";

const ERROR_ID = "newpin-error";
type NewPinError = ResetPinErrorCode | "not_ready";

/**
 * Atur PIN baru (R3): tujuan tautan di email Lupa PIN. PIN baru dengan
 * ulangan, disimpan lewat `POST /auth/reset-password/{token}`. Pesan sukses
 * hanya tampil setelah server menyimpan. Tautan berlaku 1 jam dan sekali
 * pakai; belum ada API untuk membaca nama akun, peran, dan batas waktu tautan
 * sebelum disimpan. Jadi syarat 6 angka untuk admin dan pemilik ditulis di
 * daftar syaratnya, dan server yang menegakkannya.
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
      (checks.length && checks.strong ? confirmRef : pinRef).current?.focus();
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
          <h1 className={AUTH.title}>
            <SharpWords text={t("auth.newpin.saved_title")} />
          </h1>
          <p className={AUTH.subtitle}>{t("auth.newpin.saved_body")}</p>
        </div>
        <AuthNotice tone="success" title={t("auth.newpin.saved_notice")} />
        <Button asChild size="xl">
          <Link href={LOGIN_PATH}>{t("auth.newpin.to_login")}</Link>
        </Button>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen tagline={t("auth.newpin.tagline")}>
      <div>
        <h1 className={AUTH.title}>
          <SharpWords text={t("auth.newpin.title")} />
        </h1>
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
          invalid={
            error === "invalid_pin" ||
            error === "pin_six" ||
            error === "pin_easy" ||
            error === "pin_reused" ||
            (error === "not_ready" && !(checks.length && checks.strong))
          }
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

        <PinChecks
          label={t("auth.newpin.checks_label")}
          items={[
            { done: checks.length, label: t("auth.newpin.check_length") },
            { done: checks.strong, label: t("auth.newpin.check_strong") },
            { done: checks.match, label: t("auth.newpin.check_match") },
          ]}
        />

        {error && (
          <AuthNotice
            tone="danger"
            id={ERROR_ID}
            action={
              linkProblem ? (
                <Button asChild variant="outline">
                  <Link href="/login/forgot-password">{t("auth.newpin.new_link")}</Link>
                </Button>
              ) : undefined
            }
          >
            {t(`auth.newpin.error.${error}`)}
          </AuthNotice>
        )}

        <SubmitButton busy={submitting} busyLabel={t("auth.newpin.saving")}>
          {t("auth.newpin.submit")}
        </SubmitButton>
      </form>

      <p className={AUTH.info}>{t("auth.newpin.keep_secret")}</p>
    </AuthScreen>
  );
}

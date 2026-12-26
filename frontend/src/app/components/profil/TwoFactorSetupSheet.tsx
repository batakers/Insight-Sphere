"use client";

import { useEffect, useReducer, useState, type FormEvent, type ReactNode } from "react";
import { Copy, Download } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { PinField } from "@/app/components/auth/PinField";
import { CheckField } from "@/app/components/ui/field";
import type { TwoFactorEnableResponse, TwoFactorSetupInitResponse } from "@/app/lib/auth-client";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  TOTP_CODE_LENGTH,
  TWO_FACTOR_SETUP_CLOSED,
  backupCodesFileName,
  backupCodesText,
  canCloseSetup,
  canVerifySetup,
  classifySetupError,
  groupSecret,
  sanitizeCode,
  setupStepNumber,
  twoFactorSetupReducer,
} from "@/app/lib/profil-view";
import { cn } from "@/app/lib/utils";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { ErrorNote } from "../Notes";
import { ProfilSheet } from "./ProfilSheet";

interface TwoFactorSetupSheetProps {
  username: string;
  onClose: () => void;
  startSetup: () => Promise<ActionResult<TwoFactorSetupInitResponse>>;
  /** Setup token from step 1, the 6-digit code, and the current PIN (never the key). */
  verifySetup: (payload: {
    setup_token: string;
    code: string;
    pin: string;
  }) => Promise<ActionResult<TwoFactorEnableResponse>>;
  /** Called only after the server turned 2FA on. */
  onEnabled?: () => void;
}

const FORM_ID = "profil-twofa-verify";
const STEP_KEYS = ["profil.twofa.step1", "profil.twofa.step2", "profil.twofa.step3"] as const;

/** Copy to the clipboard; false when the browser refuses (no permission, old browser). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * "Unduh .txt": a local file made in the browser. The object URL is released a
 * moment later, after the browser started the download (releasing it in the
 * same tick can cancel the download in some browsers). This is the one
 * `setTimeout` allowed in Profil: it saves nothing.
 */
function downloadText(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Aktifkan verifikasi 2 langkah dalam 3 langkah (papan Profil, panel kanan):
 *   1. pindai kode QR dari `/auth/2fa/setup/init`, atau ketik kuncinya (Salin);
 *   2. masukkan 6 angka dari aplikasi (`/auth/2fa/setup/verify`);
 *   3. simpan 10 kode cadangan, yang hanya tampil sekali.
 *
 * Kunci, gambar QR, dan kode cadangan hanya ada di state reducer lembar ini:
 * tidak dicatat, tidak disimpan di browser, dan tidak masuk cache React
 * Query. Menutup lembar mengosongkannya, dan induknya melepas lembar ini.
 * Kode cadangan baru bisa ditutup setelah "Saya sudah menyimpan" dicentang.
 */
export function TwoFactorSetupSheet({ username, onClose, startSetup, verifySetup, onEnabled }: TwoFactorSetupSheetProps) {
  const { t } = useTranslation();
  const [state, dispatch] = useReducer(twoFactorSetupReducer, TWO_FACTOR_SETUP_CLOSED, (closed) =>
    twoFactorSetupReducer(closed, { type: "opened" }),
  );
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState<"key" | "codes" | "failed" | null>(null);

  // Step 1: a new key from the server. A late answer after closing is ignored.
  useEffect(() => {
    let active = true;
    void startSetup().then((result) => {
      if (!active) return;
      if (result.ok) {
        dispatch({
          type: "loaded",
          secret: result.data.secret,
          qrCodeBase64: result.data.qr_code_base64,
          setupToken: result.data.setup_token,
        });
      } else {
        dispatch({ type: "loadFailed", error: classifySetupError(result.failure) });
      }
    });
    return () => {
      active = false;
    };
  }, [attempt, startSetup]);

  const close = () => {
    if (!canCloseSetup(state)) return;
    dispatch({ type: "closed" });
    onClose();
  };

  const retry = () => {
    dispatch({ type: "opened" });
    setAttempt((value) => value + 1);
  };

  const copy = async (text: string, what: "key" | "codes") => {
    setCopied((await copyText(text)) ? what : "failed");
  };

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state.step !== "verify" || !canVerifySetup(state)) return;
    dispatch({ type: "submitted" });
    // The server only trusts the key inside the signed setup token, plus the PIN.
    const result = await verifySetup({ setup_token: state.setupToken, code: state.code, pin: state.pin });
    if (result.ok) {
      dispatch({ type: "enabled", backupCodes: result.data.backup_codes });
      setCopied(null);
      onEnabled?.();
      return;
    }
    dispatch({ type: "rejected", error: classifySetupError(result.failure) });
  };

  const stepNumber = setupStepNumber(state);
  const stepper = (
    <ol className={PROFIL.steps} aria-label={t("profil.twofa.steps")}>
      {STEP_KEYS.map((key, index) => {
        const number = index + 1;
        const done = number < stepNumber;
        const current = number === stepNumber;
        return (
          <li
            key={key}
            aria-current={current ? "step" : undefined}
            className={cn(PROFIL.step, current && PROFIL.stepCurrent, done && PROFIL.stepDone)}
          >
            <span
              aria-hidden="true"
              className={cn(PROFIL.stepBar, done && PROFIL.stepBarDone, current && PROFIL.stepBarCurrent)}
            />
            {`${number}. ${t(key)}`}
          </li>
        );
      })}
    </ol>
  );

  let body: ReactNode;
  let footer: ReactNode;
  if (state.step === "loading" || state.step === "closed") {
    body = (
      <div role="status" aria-label={t("profil.twofa.loading")} className={PROFIL.qrBox}>
        <Skeleton aria-hidden="true" className="size-32 shrink-0 rounded-xl" />
        <span aria-hidden="true" className={cn(PROFIL.qrText, "gap-2")}>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </span>
      </div>
    );
    footer = (
      <Button variant="outline" size="lg" onClick={close}>
        {t("profil.cancel")}
      </Button>
    );
  } else if (state.step === "loadFailed") {
    body = <ErrorNote>{t(`profil.error.${state.error}`)}</ErrorNote>;
    footer = (
      <>
        <Button variant="outline" size="lg" onClick={close}>
          {t("profil.cancel")}
        </Button>
        {state.error !== "already_enabled" ? (
          <Button size="lg" onClick={retry}>
            {t("profil.retry")}
          </Button>
        ) : null}
      </>
    );
  } else if (state.step === "scan") {
    body = (
      <>
        <div className={PROFIL.qrBox}>
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL from the server, never cached or optimized */}
          <img
            src={`data:image/png;base64,${state.qrCodeBase64}`}
            alt={t("profil.twofa.qr_alt")}
            width={128}
            height={128}
            className={PROFIL.qrImage}
          />
          <div className={PROFIL.qrText}>
            <p className="m-0 text-body">{t("profil.twofa.scan_hint")}</p>
            <p className={cn(PROFIL.label, "mt-1 mb-0")}>{t("profil.twofa.key_label")}</p>
            <span className={PROFIL.secret}>{groupSecret(state.secret)}</span>
            <Button variant="outline" onClick={() => void copy(state.secret, "key")} className="self-start">
              <Copy aria-hidden="true" />
              {t("profil.twofa.copy_key")}
            </Button>
            <span role="status" className="text-caption text-text-secondary">
              {copied === "key" ? t("profil.twofa.copied") : copied === "failed" ? t("profil.twofa.copy_failed") : ""}
            </span>
          </div>
        </div>
        <div className={PROFIL.box}>{t("profil.twofa.scan_note")}</div>
      </>
    );
    footer = (
      <>
        <Button variant="outline" size="lg" onClick={close}>
          {t("profil.cancel")}
        </Button>
        <Button size="lg" onClick={() => dispatch({ type: "next" })}>
          {t("profil.twofa.next")}
        </Button>
      </>
    );
  } else if (state.step === "verify") {
    const errorId = state.error ? `${FORM_ID}-error` : undefined;
    body = (
      <form id={FORM_ID} noValidate onSubmit={handleVerify} className="flex flex-col gap-4">
        <PinField
          id="profil-twofa-code"
          label={t("profil.twofa.code_label")}
          value={state.code}
          onChange={(value) => dispatch({ type: "codeChanged", code: value })}
          autoComplete="one-time-code"
          masked={false}
          boxes={TOTP_CODE_LENGTH}
          sanitize={(raw) => sanitizeCode(raw, "totp")}
          hint={t("profil.twofa.code_hint")}
          invalid={state.error === "wrong_code"}
          describedBy={errorId}
          disabled={state.submitting}
          autoFocus
        />
        <PinField
          id="profil-twofa-pin"
          label={t("profil.twofa.pin_label")}
          value={state.pin}
          onChange={(value) => dispatch({ type: "pinChanged", pin: value })}
          autoComplete="current-password"
          invalid={state.error === "wrong_pin"}
          describedBy={errorId}
          disabled={state.submitting}
        />
        <div className={PROFIL.box}>
          {t("profil.twofa.verify_note")} {t("profil.session.others_out")}
        </div>
        {state.error ? <ErrorNote id={errorId}>{t(`profil.error.${state.error}`)}</ErrorNote> : null}
      </form>
    );
    footer = (
      <>
        <Button variant="outline" size="lg" onClick={() => dispatch({ type: "back" })} disabled={state.submitting}>
          {t("profil.twofa.back")}
        </Button>
        <Button
          type="submit"
          size="lg"
          form={FORM_ID}
          disabled={!state.submitting && !canVerifySetup(state)}
          busy={state.submitting}
          busyLabel={t("profil.twofa.verifying")}
        >
          {t("profil.twofa.verify")}
        </Button>
      </>
    );
  } else {
    const codes = state.backupCodes;
    const text = backupCodesText(codes, t("profil.twofa.file_title", { username }));
    body = (
      <>
        <p className="m-0 text-body">{t("profil.twofa.codes_intro")}</p>
        <ul className={PROFIL.codes} aria-label={t("profil.twofa.codes_label")}>
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <div className={PROFIL.codeActions}>
          <Button variant="outline" onClick={() => void copy(codes.join("\n"), "codes")}>
            <Copy aria-hidden="true" />
            {t("profil.twofa.copy_codes")}
          </Button>
          <Button variant="outline" onClick={() => downloadText(text, backupCodesFileName(username))}>
            <Download aria-hidden="true" />
            {t("profil.twofa.download_codes")}
          </Button>
        </div>
        <span role="status" className="text-caption text-text-secondary">
          {copied === "codes" ? t("profil.twofa.copied") : copied === "failed" ? t("profil.twofa.copy_failed") : ""}
        </span>
        <div className={PROFIL.box}>{t("profil.twofa.codes_note")}</div>
        <CheckField
          label={t("profil.twofa.saved_confirm")}
          checked={state.saved}
          onChange={() => dispatch({ type: "savedToggled" })}
          className="flex-row-reverse"
        />
      </>
    );
    footer = (
      <Button size="lg" onClick={close} disabled={!state.saved}>
        {t("profil.twofa.done")}
      </Button>
    );
  }

  return (
    <ProfilSheet
      title={t("profil.twofa.title")}
      meta={t("profil.twofa.step_of", { step: stepNumber, total: 3 })}
      onClose={close}
      dismissible={canCloseSetup(state) && !(state.step === "verify" && state.submitting)}
      footer={footer}
    >
      {stepper}
      {body}
    </ProfilSheet>
  );
}

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { SharpWords } from "@/app/components/motion/SharpWords";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { AuthNotice } from "@/app/components/auth/AuthNotice";
import { AuthScreen } from "@/app/components/auth/AuthScreen";
import { PinField } from "@/app/components/auth/PinField";
import { SubmitButton } from "@/app/components/auth/SubmitButton";
import { TextField } from "@/app/components/auth/TextField";
import { useTranslation } from "@/app/i18n";
import { acceptInvite, describeAuthError, fetchInvitePreview, type InvitePreview } from "@/app/lib/auth-client";
import { AUTH } from "@/app/lib/auth-screen";
import { givesFullAccess } from "@/app/lib/pengguna-view";
import { LOGIN_PATH } from "@/app/lib/route-policy";
import {
  USERNAME_MAX_LENGTH,
  classifyInviteError,
  formatInviteDeadline,
  isValidUsername,
  newPinChecks,
  normalizeUsername,
  type InviteErrorCode,
} from "@/app/lib/sign-in";
import { cn } from "@/app/lib/utils";

const ERROR_ID = "join-error";
type JoinError = InviteErrorCode | "username_short" | "username_space" | "pin_length" | "pin_mismatch";
type Preview =
  | { status: "loading" }
  | { status: "ready"; invite: InvitePreview }
  | { status: "failed"; error: InviteErrorCode };

/** Invite preview as a screen state; never throws. */
async function requestPreview(token: string): Promise<Preview> {
  try {
    return { status: "ready", invite: await fetchInvitePreview(token) };
  } catch (err) {
    const { status, detail } = describeAuthError(err);
    return { status: "failed", error: classifyInviteError(status, detail) };
  }
}

/**
 * Terima undangan (R3): nama, peran, cabang, dan batas waktu dari
 * `GET /auth/invite-preview/{token}`, lalu username dan PIN untuk
 * `POST /auth/accept-invite/{token}`. Akun dianggap jadi hanya setelah server
 * menjawab sukses; lalu pegawai masuk lewat /login.
 */
export default function AcceptInvitePage() {
  const { t, lang } = useTranslation();
  const params = useParams<{ token: string }>();
  const token = typeof params.token === "string" ? params.token : "";

  const [preview, setPreview] = useState<Preview>({ status: "loading" });
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<JoinError | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void requestPreview(token).then((next) => {
      if (active) setPreview(next);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const retry = () => {
    setPreview({ status: "loading" });
    void requestPreview(token).then(setPreview);
  };

  const fullAccess = preview.status === "ready" && givesFullAccess(preview.invite.role);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const cleanUsername = normalizeUsername(username);
    if (!isValidUsername(cleanUsername)) {
      setError(/\s/.test(cleanUsername) ? "username_space" : "username_short");
      usernameRef.current?.focus();
      return;
    }
    const checks = newPinChecks(pin, confirm, fullAccess);
    if (!checks.length || !checks.strong) {
      setError(checks.length ? "pin_easy" : fullAccess ? "pin_six" : "pin_length");
      pinRef.current?.focus();
      return;
    }
    if (pin !== confirm) {
      setError("pin_mismatch");
      confirmRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await acceptInvite(token, { username: cleanUsername, pin });
      setPin("");
      setConfirm("");
      setCreated(cleanUsername);
    } catch (err) {
      const { status, detail } = describeAuthError(err);
      const code = classifyInviteError(status, detail);
      setError(code);
      if (code === "username_taken") usernameRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const tagline = t("auth.join.tagline");

  if (preview.status === "loading") {
    return (
      <AuthScreen tagline={tagline}>
        <div role="status" aria-label={t("auth.join.loading")} className="flex flex-col gap-5">
          <Skeleton aria-hidden="true" className="h-10 w-3/5" />
          <Skeleton aria-hidden="true" className="h-5 w-4/5" />
          <Skeleton aria-hidden="true" className="h-24 w-full rounded-2xl" />
          <Skeleton aria-hidden="true" className="h-13 w-full" />
          <Skeleton aria-hidden="true" className="h-13.5 w-full" />
          <Skeleton aria-hidden="true" className="h-13 w-full rounded-full" />
        </div>
      </AuthScreen>
    );
  }

  if (preview.status === "failed") {
    const canRetry = preview.error === "network" || preview.error === "server";
    return (
      <AuthScreen tagline={tagline}>
        <div>
          <h1 className={AUTH.title}>
            <SharpWords text={t("auth.join.unavailable_title")} />
          </h1>
        </div>
        <AuthNotice
          tone="danger"
          action={
            canRetry ? (
              <Button variant="outline" onClick={retry}>
                {t("common.retry")}
              </Button>
            ) : undefined
          }
        >
          {t(`auth.join.error.${preview.error}`)}
        </AuthNotice>
        <Button asChild variant="outline" size="xl">
          <Link href={LOGIN_PATH}>{t("auth.join.to_login")}</Link>
        </Button>
      </AuthScreen>
    );
  }

  const { invite } = preview;
  const firstName = invite.full_name?.trim().split(/\s+/)[0] ?? "";
  const branch =
    invite.branch_name ??
    (invite.store_nbr !== null ? t("auth.join.branch_number", { nbr: invite.store_nbr }) : t("auth.join.all_branches"));

  if (created) {
    return (
      <AuthScreen tagline={tagline}>
        <div>
          <h1 className={AUTH.title}>
            <SharpWords text={t("auth.join.created_title")} />
          </h1>
          <p className={AUTH.subtitle}>{t("auth.join.created_body", { username: created })}</p>
        </div>
        <AuthNotice tone="success" title={t("auth.join.created_notice")} />
        <Button asChild size="xl">
          <Link href={LOGIN_PATH}>{t("auth.join.to_login")}</Link>
        </Button>
      </AuthScreen>
    );
  }

  const describedBy = error ? ERROR_ID : undefined;

  return (
    <AuthScreen tagline={tagline}>
      <div>
        <h1 className={AUTH.title}>
          <SharpWords text={firstName ? t("auth.join.title_named", { name: firstName }) : t("auth.join.title")} />
        </h1>
        <p className={AUTH.subtitle}>{t("auth.join.subtitle", { name: invite.inviter_name })}</p>
      </div>

      <dl className={cn(AUTH.details, "m-0")}>
        <div className={AUTH.detailRow}>
          <dt className={AUTH.detailLabel}>{t("auth.join.role")}</dt>
          <dd className={cn(AUTH.detailValue, "m-0")}>{t(`um.role.${invite.role}`)}</dd>
        </div>
        <div className={AUTH.detailRow}>
          <dt className={AUTH.detailLabel}>{t("auth.join.branch")}</dt>
          <dd className={cn(AUTH.detailValue, "m-0")}>{branch}</dd>
        </div>
        <div className={AUTH.detailRow}>
          <dt className={AUTH.detailLabel}>{t("auth.join.expires")}</dt>
          <dd className={cn(AUTH.detailValue, "m-0")}>{formatInviteDeadline(invite.expires_at, lang)}</dd>
        </div>
      </dl>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5" aria-busy={submitting}>
        <TextField
          id="join-username"
          label={t("auth.join.username")}
          hint={t("auth.join.username_hint")}
          type="text"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={USERNAME_MAX_LENGTH}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            setError(null);
          }}
          invalid={error === "username_short" || error === "username_space" || error === "username_taken"}
          describedBy={describedBy}
          inputRef={usernameRef}
          autoFocus
        />
        <PinField
          id="join-pin"
          label={t("auth.join.pin")}
          hint={t(fullAccess ? "auth.join.pin_hint_six" : "auth.join.pin_hint")}
          value={pin}
          onChange={(value) => {
            setPin(value);
            setError(null);
          }}
          autoComplete="new-password"
          invalid={error === "pin_length" || error === "pin_six" || error === "pin_easy"}
          describedBy={describedBy}
          inputRef={pinRef}
        />
        <PinField
          id="join-confirm"
          label={t("auth.join.confirm")}
          value={confirm}
          onChange={(value) => {
            setConfirm(value);
            setError(null);
          }}
          autoComplete="new-password"
          invalid={error === "pin_mismatch"}
          describedBy={describedBy}
          inputRef={confirmRef}
        />

        {error && (
          <AuthNotice tone="danger" id={ERROR_ID}>
            {t(`auth.join.error.${error}`)}
          </AuthNotice>
        )}

        <SubmitButton busy={submitting} busyLabel={t("auth.join.creating")}>
          {t("auth.join.submit")}
        </SubmitButton>
      </form>

      <p className="m-0 text-center text-body text-text-strong">
        {t("auth.join.have_account")}{" "}
        <Button asChild variant="link">
          <Link href={LOGIN_PATH}>{t("auth.join.sign_in")}</Link>
        </Button>
      </p>
    </AuthScreen>
  );
}

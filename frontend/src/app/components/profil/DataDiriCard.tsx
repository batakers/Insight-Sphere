"use client";

import { useReducer, useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { ReadonlyField, TextField } from "@/app/components/ui/field";
import { useTranslation } from "@/app/i18n";
import type { BackendUser } from "@/app/lib/auth-client";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
  SUBMIT_IDLE,
  classifyProfileSaveError,
  needsReauth,
  profileChanges,
  profileFormErrors,
  profileFormFrom,
  submitReducer,
  type ProfileForm,
  type ProfileSaveRequest,
} from "@/app/lib/profil-view";
import { givesFullAccess } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { ErrorNote, SavedNote } from "../Notes";
import { ReauthSheet, type ReauthCredentials } from "./ReauthSheet";

interface DataDiriCardProps {
  user: BackendUser;
  /** Whether a 2FA code is needed to confirm an email change. */
  twoFactorEnabled: boolean;
  /** Akun demo: data dirinya hanya bisa dilihat (SPEC 4.14). */
  locked?: boolean;
  onSave: (changes: ProfileSaveRequest) => Promise<ActionResult<BackendUser>>;
}

function sameForm(a: ProfileForm, b: ProfileForm): boolean {
  return a.fullName === b.fullName && a.email === b.email && a.phone === b.phone;
}

/**
 * Kartu "Data diri" (papan Profil): nama lengkap, username terkunci, email
 * untuk tautan lupa PIN, dan nomor HP lewat `PATCH /auth/me`. Hanya field
 * yang berubah yang dikirim. "Tersimpan" baru tampil setelah server menjawab.
 * Nama kasir dan manajer stok hanya diubah admin atau pemilik (SPEC 4.12).
 * Mengganti email membuka lembar PIN dulu (dan kode 2FA kalau aktif), karena
 * server memintanya (review keamanan R9). Foto belum bisa diganti karena
 * belum ada API unggah foto, jadi yang tampil huruf depan nama.
 */
export function DataDiriCard({ user, twoFactorEnabled, locked = false, onSave }: DataDiriCardProps) {
  const { t } = useTranslation();
  const serverForm = profileFormFrom(user);
  const [base, setBase] = useState<ProfileForm>(serverForm);
  const [form, setForm] = useState<ProfileForm>(serverForm);
  const [showErrors, setShowErrors] = useState(false);
  const [state, dispatch] = useReducer(submitReducer, SUBMIT_IDLE);
  const [reauthOpen, setReauthOpen] = useState(false);

  // New server values (a save here, or a reload) replace the form unless the
  // user is in the middle of editing it.
  if (!sameForm(base, serverForm)) {
    setBase(serverForm);
    if (sameForm(form, base)) setForm(serverForm);
  }

  const changes = profileChanges(serverForm, form);
  const hasChanges = Object.keys(changes).length > 0;
  const nameLocked = !givesFullAccess(user.role);
  const errors = showErrors ? profileFormErrors(form, nameLocked) : {};
  const submitting = state.status === "submitting";
  const initial = (form.fullName.trim() || user.username).charAt(0);

  const edit = (field: keyof ProfileForm, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    dispatch({ type: "edited" });
  };

  /** Send the changes; `credentials` (PIN, code) only when the email changes. */
  const save = async (credentials?: ReauthCredentials) => {
    dispatch({ type: "submitted" });
    const result = await onSave(credentials ? { ...changes, ...credentials } : changes);
    if (result.ok) {
      dispatch({ type: "confirmed" });
      // Show what the server stored (it trims the name, empties become null).
      const saved = profileFormFrom(result.data);
      setBase(saved);
      setForm(saved);
      setShowErrors(false);
      setReauthOpen(false);
      return;
    }
    dispatch({ type: "rejected", error: classifyProfileSaveError(result.failure) });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || !hasChanges) return;
    setShowErrors(true);
    if (Object.keys(profileFormErrors(form, nameLocked)).length > 0) return;
    if (needsReauth(changes)) {
      // The server asks for the PIN before changing the email.
      dispatch({ type: "edited" });
      setReauthOpen(true);
      return;
    }
    await save();
  };

  const fieldError = (field: keyof ProfileForm) => {
    const error = errors[field];
    return error ? t(`profil.data.error.${field}.${error}`) : null;
  };
  return (
    <Card aria-labelledby="profil-data-title">
      <CardContent className={PROFIL.identity}>
        <span aria-hidden="true" className={PROFIL.avatar}>
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="profil-data-title" className={PROFIL.cardTitle}>
            {t("profil.data.title")}
          </h2>
          <p className={cn(PROFIL.help, "mt-0.5")}>{t("profil.data.subtitle")}</p>
        </div>
      </CardContent>

      <CardContent>
        <form noValidate onSubmit={handleSubmit}>
          <div className={PROFIL.fields}>
            {nameLocked ? (
              <ReadonlyField label={t("profil.data.name")} help={t("profil.data.name_help")} locked>
                {user.full_name || t("pengguna.panel.not_filled")}
              </ReadonlyField>
            ) : (
              <TextField
                id="profil-name"
                label={t("profil.data.name")}
                error={fieldError("fullName")}
                autoComplete="name"
                maxLength={NAME_MAX_LENGTH}
                value={form.fullName}
                onChange={(value) => edit("fullName", value)}
                disabled={submitting || locked}
              />
            )}
            <ReadonlyField label={t("profil.data.username")} help={t("profil.data.username_help")} locked>
              @{user.username}
            </ReadonlyField>
            <TextField
              id="profil-email"
              label={t("profil.data.email")}
              error={fieldError("email")}
              help={t("profil.data.email_help")}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={form.email}
              onChange={(value) => edit("email", value)}
              disabled={submitting || locked}
            />
            <TextField
              id="profil-phone"
              label={t("profil.data.phone")}
              error={fieldError("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX_LENGTH}
              value={form.phone}
              onChange={(value) => edit("phone", value)}
              disabled={submitting || locked}
            />
          </div>

          {state.status === "failed" && state.error && !reauthOpen ? (
            <ErrorNote className="mt-4">{t(`profil.error.${state.error}`)}</ErrorNote>
          ) : null}

          <div className={PROFIL.formFoot}>
            {state.status === "saved" ? <SavedNote>{t("profil.data.saved")}</SavedNote> : null}
            <Button
              type="submit"
              variant="outline"
              disabled={!hasChanges}
              busy={submitting}
              busyLabel={t("profil.saving")}
            >
              {t("profil.data.save")}
            </Button>
          </div>
        </form>
      </CardContent>

      {reauthOpen ? (
        <ReauthSheet
          title={t("profil.reauth.title")}
          submitLabel={t("profil.reauth.submit")}
          twoFactorEnabled={twoFactorEnabled}
          submitting={submitting}
          error={state.status === "failed" ? t(`profil.error.${state.error}`) : null}
          refused={state.status === "failed" && state.error === "reauth_failed"}
          onClose={() => {
            setReauthOpen(false);
            dispatch({ type: "edited" });
          }}
          onConfirm={(credentials) => void save(credentials)}
        >
          {changes.email ? t("profil.reauth.new_email", { email: changes.email }) : t("profil.reauth.removed")}
          {user.email ? ` ${t("profil.reauth.note")}` : null}
        </ReauthSheet>
      ) : null}
    </Card>
  );
}

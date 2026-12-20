"use client";

import { useReducer, useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import type { BackendUser } from "@/app/lib/auth-client";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
  SUBMIT_IDLE,
  classifyProfileSaveError,
  profileChanges,
  profileFormErrors,
  profileFormFrom,
  submitReducer,
  type ProfileChanges,
  type ProfileForm,
} from "@/app/lib/profil-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { FormError, SavedNote } from "./ProfilStates";

interface DataDiriCardProps {
  user: BackendUser;
  onSave: (changes: ProfileChanges) => Promise<ActionResult<BackendUser>>;
}

function sameForm(a: ProfileForm, b: ProfileForm): boolean {
  return a.fullName === b.fullName && a.email === b.email && a.phone === b.phone;
}

/**
 * Kartu "Data diri" (papan Profil): nama lengkap, username terkunci, email
 * untuk tautan lupa PIN, dan nomor HP lewat `PATCH /auth/me`. Hanya field
 * yang berubah yang dikirim. "Tersimpan" baru tampil setelah server menjawab.
 * Foto belum bisa diganti karena belum ada API unggah foto, jadi yang tampil
 * huruf depan nama.
 */
export function DataDiriCard({ user, onSave }: DataDiriCardProps) {
  const { t } = useTranslation();
  const serverForm = profileFormFrom(user);
  const [base, setBase] = useState<ProfileForm>(serverForm);
  const [form, setForm] = useState<ProfileForm>(serverForm);
  const [showErrors, setShowErrors] = useState(false);
  const [state, dispatch] = useReducer(submitReducer, SUBMIT_IDLE);

  // New server values (a save here, or a reload) replace the form unless the
  // user is in the middle of editing it.
  if (!sameForm(base, serverForm)) {
    setBase(serverForm);
    if (sameForm(form, base)) setForm(serverForm);
  }

  const changes = profileChanges(serverForm, form);
  const hasChanges = Object.keys(changes).length > 0;
  const errors = showErrors ? profileFormErrors(form) : {};
  const submitting = state.status === "submitting";
  const initial = (form.fullName.trim() || user.username).charAt(0);

  const edit = (field: keyof ProfileForm, value: string) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    dispatch({ type: "edited" });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || !hasChanges) return;
    setShowErrors(true);
    if (Object.keys(profileFormErrors(form)).length > 0) return;
    dispatch({ type: "submitted" });
    const result = await onSave(changes);
    if (result.ok) {
      dispatch({ type: "confirmed" });
      // Show what the server stored (it trims the name, empties become null).
      const saved = profileFormFrom(result.data);
      setBase(saved);
      setForm(saved);
      setShowErrors(false);
      return;
    }
    dispatch({ type: "rejected", error: classifyProfileSaveError(result.failure) });
  };

  const fieldError = (field: keyof ProfileForm) => {
    const error = errors[field];
    return error ? t(`profil.data.error.${field}.${error}`) : null;
  };
  const nameError = fieldError("fullName");
  const emailError = fieldError("email");
  const phoneError = fieldError("phone");

  return (
    <section aria-labelledby="profil-data-title" className={PROFIL.card}>
      <div className={PROFIL.identity}>
        <span aria-hidden="true" className={PROFIL.avatar}>
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="profil-data-title" className={PROFIL.cardTitle}>
            {t("profil.data.title")}
          </h2>
          <p className={cn(PROFIL.help, "mt-0.5")}>{t("profil.data.subtitle")}</p>
        </div>
      </div>

      <form noValidate onSubmit={handleSubmit}>
        <div className={PROFIL.fields}>
          <div>
            <label htmlFor="profil-name" className={PROFIL.label}>
              {t("profil.data.name")}
            </label>
            <input
              id="profil-name"
              type="text"
              autoComplete="name"
              maxLength={NAME_MAX_LENGTH}
              value={form.fullName}
              onChange={(event) => edit("fullName", event.target.value)}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "profil-name-error" : undefined}
              disabled={submitting}
              className={PROFIL.input}
            />
            {nameError ? (
              <p id="profil-name-error" className={PROFIL.fieldError}>
                {nameError}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="profil-username" className={PROFIL.label}>
              {t("profil.data.username")}
            </label>
            <div className={PROFIL.readonly}>
              <Lock className={cn(SIZE.iconSm, "shrink-0")} aria-hidden="true" />
              <input
                id="profil-username"
                type="text"
                readOnly
                value={`@${user.username}`}
                aria-describedby="profil-username-help"
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-body text-text-strong outline-none"
              />
            </div>
            <p id="profil-username-help" className={PROFIL.help}>
              {t("profil.data.username_help")}
            </p>
          </div>

          <div>
            <label htmlFor="profil-email" className={PROFIL.label}>
              {t("profil.data.email")}
            </label>
            <input
              id="profil-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={form.email}
              onChange={(event) => edit("email", event.target.value)}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "profil-email-help profil-email-error" : "profil-email-help"}
              disabled={submitting}
              className={PROFIL.input}
            />
            <p id="profil-email-help" className={PROFIL.help}>
              {t("profil.data.email_help")}
            </p>
            {emailError ? (
              <p id="profil-email-error" className={PROFIL.fieldError}>
                {emailError}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="profil-phone" className={PROFIL.label}>
              {t("profil.data.phone")}
            </label>
            <input
              id="profil-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PHONE_MAX_LENGTH}
              value={form.phone}
              onChange={(event) => edit("phone", event.target.value)}
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={phoneError ? "profil-phone-error" : undefined}
              disabled={submitting}
              className={PROFIL.input}
            />
            {phoneError ? (
              <p id="profil-phone-error" className={PROFIL.fieldError}>
                {phoneError}
              </p>
            ) : null}
          </div>
        </div>

        {state.status === "failed" && state.error ? (
          <div className="mt-4">
            <FormError>{t(`profil.error.${state.error}`)}</FormError>
          </div>
        ) : null}

        <div className={PROFIL.formFoot}>
          {state.status === "saved" ? <SavedNote>{t("profil.data.saved")}</SavedNote> : null}
          <button type="submit" disabled={!hasChanges || submitting} aria-busy={submitting} className={PROFIL.outlineButton}>
            {submitting ? t("profil.saving") : t("profil.data.save")}
          </button>
        </div>
      </form>
    </section>
  );
}

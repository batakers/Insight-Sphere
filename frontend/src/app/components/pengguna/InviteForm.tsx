"use client";

import { useState, type FormEvent } from "react";
import { Dialog } from "radix-ui";
import { ChevronDown, X } from "lucide-react";
import type { PenggunaActions, PenggunaBranch } from "@/app/hooks/usePenggunaData";
import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import {
  classifyUserError,
  editBranchOptions,
  EMPTY_INVITE_FORM,
  inviteFormErrors,
  inviteRequest,
  NAME_MAX_LENGTH,
  needsBranch,
  ROLE_ORDER,
  type InviteForm as InviteFormValues,
  type PenggunaErrorCode,
} from "@/app/lib/pengguna-view";
import { SIZE } from "@/app/lib/spacing";
import { roleLabel } from "./UserTable";

interface InviteFormProps {
  /** null until the branch list loaded. */
  branches: PenggunaBranch[] | null;
  server: Pick<PenggunaActions, "invite">;
  onClose: () => void;
  /** The server made the invite: the panel switches to its link. */
  onInvited: (inviteId: string) => void;
  inDialog: boolean;
  titleId: string;
}

/**
 * "Undang pegawai": name, role, branch, and an optional email. The employee
 * picks a username and PIN on the invite page, so neither is asked here.
 */
export function InviteForm({ branches, server, onClose, onInvited, inDialog, titleId }: InviteFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<InviteFormValues>(EMPTY_INVITE_FORM);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PenggunaErrorCode | null>(null);

  const errors = showErrors ? inviteFormErrors(form) : {};
  const nameError = errors.fullName ? t("pengguna.edit.error.name_required") : null;
  const branchError = errors.storeNbr ? t("pengguna.edit.error.branch_required") : null;
  const emailError = errors.email ? t("pengguna.edit.error.email_invalid") : null;
  const fieldId = (name: string) => `${titleId}-${name}`;

  const edit = (patch: Partial<InviteFormValues>) => {
    setForm((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (Object.keys(inviteFormErrors(form)).length > 0) return;
    setBusy(true);
    setError(null);
    const result = await server.invite(inviteRequest(form));
    setBusy(false);
    if (result.ok) onInvited(result.data.id);
    else setError(classifyUserError(result.failure));
  };

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={PENGGUNA.panelTitle}>
      {t("pengguna.invite.title")}
    </h2>
  );

  return (
    <>
      <div className={PENGGUNA.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={PENGGUNA.panelMeta}>{t("pengguna.invite.intro")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("pengguna.invite.close")} className={PENGGUNA.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <p role="alert" className={PENGGUNA.formError}>
          {t(`pengguna.error.${error}`)}
        </p>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className={PENGGUNA.form} aria-label={t("pengguna.invite.title")}>
        <div>
          <label htmlFor={fieldId("name")} className={PENGGUNA.label}>
            {t("pengguna.edit.name")}
          </label>
          <input
            id={fieldId("name")}
            type="text"
            // Beside the table the click stays on the button; the sheet moves the focus itself.
            autoFocus={!inDialog}
            autoComplete="off"
            maxLength={NAME_MAX_LENGTH}
            value={form.fullName}
            onChange={(event) => edit({ fullName: event.target.value })}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? fieldId("name-error") : undefined}
            className={PENGGUNA.input}
          />
          {nameError ? (
            <p id={fieldId("name-error")} className={PENGGUNA.fieldError}>
              {nameError}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor={fieldId("role")} className={PENGGUNA.label}>
            {t("pengguna.edit.role")}
          </label>
          <div className={PENGGUNA.selectField}>
            <select
              id={fieldId("role")}
              value={form.role}
              onChange={(event) => {
                const next = ROLE_ORDER.find((role) => role === event.target.value);
                if (next) edit({ role: next });
              }}
              className={PENGGUNA.selectInput}
            >
              {ROLE_ORDER.map((role) => (
                <option key={role} value={role}>
                  {roleLabel(t, role)}
                </option>
              ))}
            </select>
            <ChevronDown className={PENGGUNA.selectInputIcon} aria-hidden="true" />
          </div>
        </div>

        <div>
          <label htmlFor={fieldId("branch")} className={PENGGUNA.label}>
            {t("pengguna.edit.branch")}
          </label>
          {needsBranch(form.role) ? (
            <>
              <div className={PENGGUNA.selectField}>
                <select
                  id={fieldId("branch")}
                  value={form.storeNbr == null ? "" : String(form.storeNbr)}
                  onChange={(event) => edit({ storeNbr: event.target.value ? Number(event.target.value) : null })}
                  aria-invalid={branchError ? true : undefined}
                  aria-describedby={branchError ? fieldId("branch-error") : undefined}
                  className={PENGGUNA.selectInput}
                >
                  <option value="">{t("pengguna.edit.choose_branch")}</option>
                  {editBranchOptions(branches ?? [], null).map((option) => (
                    <option key={option.storeNbr} value={String(option.storeNbr)}>
                      {option.name ?? t("pengguna.branch.number", { nbr: option.storeNbr })}
                    </option>
                  ))}
                </select>
                <ChevronDown className={PENGGUNA.selectInputIcon} aria-hidden="true" />
              </div>
              {branchError ? (
                <p id={fieldId("branch-error")} className={PENGGUNA.fieldError}>
                  {branchError}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p id={fieldId("branch")} className={PENGGUNA.readonly}>
                {t("pengguna.branch.all")}
              </p>
              <p className={PENGGUNA.fieldHelp}>{t("pengguna.edit.branch_all_help")}</p>
            </>
          )}
        </div>

        <div>
          <label htmlFor={fieldId("email")} className={PENGGUNA.label}>
            {t("pengguna.invite.email")}
          </label>
          <input
            id={fieldId("email")}
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={form.email}
            onChange={(event) => edit({ email: event.target.value })}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? fieldId("email-error") : fieldId("email-help")}
            className={PENGGUNA.input}
          />
          {emailError ? (
            <p id={fieldId("email-error")} className={PENGGUNA.fieldError}>
              {emailError}
            </p>
          ) : (
            <p id={fieldId("email-help")} className={PENGGUNA.fieldHelp}>
              {t("pengguna.invite.email_help")}
            </p>
          )}
        </div>

        <button type="submit" disabled={busy} className={PENGGUNA.primaryButton}>
          {busy ? t("pengguna.busy") : t("pengguna.invite.submit")}
        </button>
      </form>
    </>
  );
}

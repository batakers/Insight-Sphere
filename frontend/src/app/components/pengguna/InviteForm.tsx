"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/app/components/ui/button";
import { TextField } from "@/app/components/ui/field";
import type { PenggunaActions, PenggunaBranch } from "@/app/hooks/usePenggunaData";
import { useRefusedForm } from "@/app/hooks/useRefusedForm";
import { useTranslation } from "@/app/i18n";
import type { PendingInvite } from "@/app/lib/auth-client";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import {
  classifyUserError,
  editBranchOptions,
  EMPTY_INVITE_FORM,
  givesFullAccess,
  inviteFormErrors,
  inviteRequest,
  NAME_MAX_LENGTH,
  type InviteForm as InviteFormValues,
  type PenggunaErrorCode,
} from "@/app/lib/pengguna-view";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { ReauthSheet, type ReauthCredentials } from "../profil/ReauthSheet";
import { BranchField, RoleField } from "./AccessFields";
import { roleLabel } from "./UserTable";

interface InviteFormProps extends PanelFrame {
  /** null until the branch list loaded. */
  branches: PenggunaBranch[] | null;
  server: Pick<PenggunaActions, "invite">;
  /** The signed-in admin uses 2FA, so an owner or admin invite asks for a code too. */
  selfTwoFactor: boolean;
  onClose: () => void;
  /** The server made the invite: the panel switches to its link. */
  onInvited: (invite: PendingInvite) => void;
}

/**
 * "Undang pegawai": name, role, branch, and an optional email. The employee
 * picks a username and PIN on the invite page, so neither is asked here.
 */
export function InviteForm({
  branches,
  server,
  selfTwoFactor,
  onClose,
  onInvited,
  inDialog,
  titleId,
}: InviteFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<InviteFormValues>(EMPTY_INVITE_FORM);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PenggunaErrorCode | null>(null);
  const [confirming, setConfirming] = useState(false);

  const errors = showErrors ? inviteFormErrors(form) : {};
  const fieldId = (name: string) => `${titleId}-${name}`;

  const edit = (patch: Partial<InviteFormValues>) => {
    setForm((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const { formRef, refuse } = useRefusedForm();
  const send = async (credentials?: ReauthCredentials) => {
    setBusy(true);
    setError(null);
    const result = await server.invite({ ...inviteRequest(form), ...credentials });
    setBusy(false);
    if (result.ok) onInvited(result.data);
    else setError(classifyUserError(result.failure));
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setShowErrors(true);
    if (Object.keys(inviteFormErrors(form)).length > 0) return refuse();
    if (givesFullAccess(form.role)) {
      setError(null);
      setConfirming(true);
    } else void send();
  };

  return (
    <>
      <PanelHead title={t("pengguna.invite.title")} onClose={onClose} takesFocus inDialog={inDialog} titleId={titleId}>
        <PanelMeta>{t("pengguna.invite.intro")}</PanelMeta>
      </PanelHead>

      {error && !confirming ? <ErrorNote>{t(`pengguna.error.${error}`)}</ErrorNote> : null}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className={PENGGUNA.form} aria-label={t("pengguna.invite.title")}>
        <TextField
          id={fieldId("name")}
          label={t("pengguna.edit.name")}
          error={errors.fullName ? t("pengguna.edit.error.name_required") : null}
          // Beside the table the click stays on the button; the sheet moves the focus itself.
          autoFocus={!inDialog}
          maxLength={NAME_MAX_LENGTH}
          value={form.fullName}
          onChange={(fullName) => edit({ fullName })}
        />
        <RoleField id={fieldId("role")} value={form.role} onChange={(role) => edit({ role })} />
        <BranchField
          id={fieldId("branch")}
          role={form.role}
          error={errors.storeNbr ? t("pengguna.edit.error.branch_required") : null}
          options={editBranchOptions(branches ?? [], null)}
          value={form.storeNbr}
          onChange={(storeNbr) => edit({ storeNbr })}
        />
        <TextField
          id={fieldId("email")}
          label={t("pengguna.invite.email")}
          error={errors.email ? t("pengguna.edit.error.email_invalid") : null}
          help={t("pengguna.invite.email_help")}
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={form.email}
          onChange={(email) => edit({ email })}
        />
        <Button type="submit" size="lg" busy={busy} busyLabel={t("pengguna.busy")}>
          {t("pengguna.invite.submit")}
        </Button>
      </form>

      {confirming ? (
        <ReauthSheet
          title={t("pengguna.grant.title")}
          submitLabel={t("pengguna.invite.submit")}
          twoFactorEnabled={selfTwoFactor}
          submitting={busy}
          error={error ? t(`pengguna.error.${error}`) : null}
          refused={error === "wrong_pin"}
          onClose={() => setConfirming(false)}
          onConfirm={(credentials) => void send(credentials)}
        >
          {t("pengguna.grant.note", { name: form.fullName.trim(), role: roleLabel(t, form.role) })}
        </ReauthSheet>
      ) : null}
    </>
  );
}

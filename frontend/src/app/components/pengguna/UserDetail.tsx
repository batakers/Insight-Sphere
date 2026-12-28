"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { ReadonlyField, TextField } from "@/app/components/ui/field";
import type { PinResetLink } from "@/app/lib/auth-client";
import type { PenggunaActions, PenggunaBranch, PenggunaResult } from "@/app/hooks/usePenggunaData";
import { useTranslation } from "@/app/i18n";
import { buildNavMenu, NAV_PROFILE } from "@/app/lib/nav-menu";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import {
  classifyUserError,
  editBranchOptions,
  editChanges,
  editFormErrors,
  editFormFrom,
  givesFullAccess,
  needsBranch,
  needsPinToSave,
  NAME_MAX_LENGTH,
  openablePages,
  PHONE_MAX_LENGTH,
  userActions,
  type EditFieldError,
  type EditForm,
  type PenggunaErrorCode,
  type UserRow,
} from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";
import { routes } from "@/app/routes";
import { ConfirmDialog } from "../ConfirmDialog";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { ReauthSheet, type ReauthCredentials } from "../profil/ReauthSheet";
import { BranchField, RoleField } from "./AccessFields";
import { InfoBox, InfoValue } from "./InfoBox";
import { ShareLink } from "./ShareLink";
import { branchLabel, roleLabel, scopeLabel, UserAvatar } from "./UserTable";

export interface UserDetailProps {
  row: UserRow;
  /** The signed-in admin; null until loaded (role change and deactivation stay closed). */
  selfId: string | null;
  /** That admin uses 2FA, so anything about an owner or admin account asks for a code too. */
  selfTwoFactor: boolean;
  /** null until the branch list loaded. */
  branches: PenggunaBranch[] | null;
  server: PenggunaActions;
  /** Sample data: nothing is sent to the server, so the actions are not shown. */
  demo: boolean;
  onClose: () => void;
}

type Busy = "save" | "deactivate" | "reactivate" | "unlock" | "reset" | null;
type Message =
  | { kind: "done"; text: string }
  | { kind: "error"; code: PenggunaErrorCode }
  | null;

function fieldErrorKey(field: keyof EditForm, error: EditFieldError): string {
  if (field === "fullName") return error === "too_long" ? "pengguna.edit.error.name_too_long" : "pengguna.edit.error.name_required";
  if (field === "storeNbr") return "pengguna.edit.error.branch_required";
  if (field === "email") return "pengguna.edit.error.email_invalid";
  return "pengguna.edit.error.phone_invalid";
}

/**
 * One account (board Pengguna, right panel): name, `@username`, role and
 * branch, status, 2FA, email, phone, and the pages that role can open, read
 * from `routes.tsx` through the menu. Actions: Ubah (inline form, `PATCH`),
 * Nonaktifkan (after a confirmation, `DELETE`), Aktifkan kembali (`PATCH
 * is_active`), Buka kunci masuk while the account is locked (`POST
 * …/unlock-login`), and Reset PIN for store staff without email (`POST
 * …/reset-pin-link`: a link where they set the PIN themselves). Every message
 * appears only after the server answered. The admin's own account has no
 * role change and no deactivation (the server refuses both too).
 */
export function UserDetail({
  row,
  selfId,
  selfTwoFactor,
  branches,
  server,
  demo,
  onClose,
  inDialog,
  titleId,
}: UserDetailProps & PanelFrame) {
  const { t, lang } = useTranslation();
  const actions = userActions(row, selfId);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EditForm>(() => editFormFrom(row));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<Message>(null);
  /** `copyOnly`: opens an owner or admin account. The row still has the old role right after a promotion. */
  const [resetLink, setResetLink] = useState<(PinResetLink & { copyOnly: boolean }) | null>(null);
  /** The action that waits for the PIN sheet. */
  const [confirming, setConfirming] = useState<"save" | "reactivate" | "reset" | null>(null);

  const firstName = row.name.split(/\s+/)[0] || row.name;
  const pages = openablePages(buildNavMenu(routes, row.role), NAV_PROFILE);
  const resetExpires = resetLink ? formatHistoryTime(resetLink.expires_at, lang) : "";

  const changes = editChanges(row, form, actions.isSelf);
  const hasChanges = Object.keys(changes).length > 0;
  const errors = showErrors ? editFormErrors(form) : {};
  const branchOptions = editBranchOptions(branches ?? [], row.storeNbr);

  /** Run one server call; the message is set only from its answer. */
  async function perform<T>(
    kind: Exclude<Busy, null>,
    call: () => Promise<PenggunaResult<T>>,
    done: string,
  ): Promise<T | null> {
    setBusy(kind);
    setMessage(null);
    const result = await call();
    setBusy(null);
    if (result.ok) {
      setMessage({ kind: "done", text: done });
      return result.data;
    }
    setMessage({ kind: "error", code: classifyUserError(result.failure) });
    return null;
  }

  const startEdit = () => {
    setForm(editFormFrom(row));
    setShowErrors(false);
    setMessage(null);
    setEditing(true);
  };

  const edit = (patch: Partial<EditForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    if (message?.kind === "error") setMessage(null);
  };

  const save = async (credentials?: ReauthCredentials) => {
    const saved = await perform(
      "save",
      () => server.update(row.id, { ...changes, ...credentials }),
      t("pengguna.done.saved"),
    );
    if (saved) {
      if (saved.pin_link) setResetLink({ ...saved.pin_link, copyOnly: true });
      setConfirming(null);
      setEditing(false);
      setShowErrors(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !hasChanges) return;
    setShowErrors(true);
    if (Object.keys(editFormErrors(form)).length > 0) return;
    if (needsPinToSave(row.role, changes)) askForPin("save");
    else void save();
  };

  const askForPin = (action: "save" | "reactivate" | "reset") => {
    setMessage(null);
    setConfirming(action);
  };

  const reactivate = async (credentials?: ReauthCredentials) => {
    const done = t("pengguna.done.reactivated", { name: row.name });
    if (await perform("reactivate", () => server.reactivate(row.id, credentials), done)) setConfirming(null);
  };

  const deactivate = () =>
    perform("deactivate", () => server.deactivate(row.id), t("pengguna.done.deactivated", { name: row.name }));

  const resetPin = async (credentials?: ReauthCredentials) => {
    setBusy("reset");
    setMessage(null);
    const result = await server.resetPin(row.id, credentials);
    setBusy(null);
    if (result.ok) {
      setResetLink({ ...result.data, copyOnly: powerful });
      setConfirming(null);
    } else setMessage({ kind: "error", code: classifyUserError(result.failure) });
  };
  const powerful = givesFullAccess(row.role);
  const confirmations = {
    save: { label: t("pengguna.edit.save"), run: save },
    reactivate: { label: t("pengguna.action.reactivate"), run: reactivate },
    reset: { label: t("pengguna.reset.button"), run: resetPin },
  };

  const nameError = errors.fullName ? t(fieldErrorKey("fullName", errors.fullName)) : null;
  const branchError = errors.storeNbr ? t(fieldErrorKey("storeNbr", errors.storeNbr)) : null;
  const emailError = errors.email ? t(fieldErrorKey("email", errors.email)) : null;
  const phoneError = errors.phone ? t(fieldErrorKey("phone", errors.phone)) : null;
  const fieldId = (name: string) => `${titleId}-${name}`;

  return (
    <>
      <PanelHead
        title={row.name}
        avatar={<UserAvatar initial={row.initial} large />}
        onClose={onClose}
        inDialog={inDialog}
        titleId={titleId}
      >
        <PanelMeta>
          {roleLabel(t, row.role)} · {branchLabel(t, row.branch)}
        </PanelMeta>
      </PanelHead>

      <div className={PENGGUNA.chips}>
        <Badge variant={row.active ? "lime" : "muted"}>
          {row.active ? t("pengguna.status.active") : t("pengguna.status.inactive")}
        </Badge>
        {row.locked && row.active ? <Badge variant="danger">{t("pengguna.status.locked")}</Badge> : null}
        {actions.isSelf ? <Badge>{t("pengguna.panel.self")}</Badge> : null}
      </div>

      {message?.kind === "done" ? <SavedNote>{message.text}</SavedNote> : null}
      {message?.kind === "error" && !confirming ? <ErrorNote>{t(`pengguna.error.${message.code}`)}</ErrorNote> : null}

      {editing ? (
        <form noValidate onSubmit={handleSubmit} className={PENGGUNA.form} aria-label={t("pengguna.edit.title")}>
          <TextField
            id={fieldId("name")}
            label={t("pengguna.edit.name")}
            error={nameError}
            maxLength={NAME_MAX_LENGTH}
            value={form.fullName}
            onChange={(fullName) => edit({ fullName })}
          />
          {actions.canChangeRole ? (
            <RoleField id={fieldId("role")} value={form.role} onChange={(role) => edit({ role })} />
          ) : (
            <ReadonlyField label={t("pengguna.edit.role")} help={t("pengguna.edit.role_self")} locked>
              {roleLabel(t, row.role)}
            </ReadonlyField>
          )}
          <BranchField
            id={fieldId("branch")}
            role={actions.isSelf ? row.role : form.role}
            error={branchError}
            options={branchOptions}
            value={form.storeNbr}
            onChange={(storeNbr) => edit({ storeNbr })}
          />
          {actions.isSelf ? (
            <ReadonlyField label={t("pengguna.edit.email")} help={t("pengguna.edit.email_self")} locked>
              {row.email ?? t("pengguna.panel.not_filled")}
            </ReadonlyField>
          ) : (
            <TextField
              id={fieldId("email")}
              label={t("pengguna.edit.email")}
              error={emailError}
              help={t("pengguna.edit.email_help")}
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={form.email}
              onChange={(email) => edit({ email })}
            />
          )}
          <TextField
            id={fieldId("phone")}
            label={t("pengguna.edit.phone")}
            error={phoneError}
            type="tel"
            inputMode="tel"
            maxLength={PHONE_MAX_LENGTH}
            value={form.phone}
            onChange={(phone) => edit({ phone })}
          />

          <div className={PENGGUNA.formActions}>
            <Button
              type="submit"
              size="lg"
              disabled={!hasChanges}
              busy={busy === "save"}
              busyLabel={t("pengguna.busy")}
            >
              {t("pengguna.edit.save")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={busy != null}
              onClick={() => {
                setEditing(false);
                setMessage(null);
              }}
            >
              {t("pengguna.edit.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className={PENGGUNA.boxes}>
            {resetLink ? (
              <ShareLink
                // A new link replaces the old one, so its "Tersalin" starts over.
                key={resetLink.link}
                label={t("pengguna.reset.link", { name: firstName })}
                link={resetLink.link}
                message={
                  resetLink.copyOnly
                    ? null
                    : t("pengguna.reset.message", { name: firstName, link: resetLink.link, time: resetExpires })
                }
                help={[
                  t("pengguna.reset.link_help", { time: resetExpires }),
                  ...(resetLink.copyOnly ? [t("pengguna.share.copy_only")] : []),
                ].join(" ")}
                focusOnMount
              />
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <InfoBox label={t("pengguna.panel.username")}>
                <p className={PENGGUNA.boxMono}>@{row.username}</p>
              </InfoBox>
              <InfoBox label={t("pengguna.panel.two_factor")}>
                <InfoValue value={row.twoFactor ? t("pengguna.panel.two_factor_on") : t("pengguna.panel.two_factor_off")} />
              </InfoBox>
            </div>
            <InfoBox label={t("pengguna.table.last_login")}>
              <InfoValue
                value={row.lastLoginAt ? formatHistoryTime(row.lastLoginAt, lang) : null}
                empty={t("pengguna.last_login.never")}
              />
            </InfoBox>
            <InfoBox label={t("pengguna.panel.email")}>
              <InfoValue value={row.email} empty={t("pengguna.panel.not_filled")} />
            </InfoBox>
            <InfoBox label={t("pengguna.panel.phone")}>
              <InfoValue value={row.phone} empty={t("pengguna.panel.not_filled")} />
            </InfoBox>
            <InfoBox label={t("pengguna.panel.pages", { name: firstName })} help={scopeLabel(t, row.branch)}>
              <InfoValue value={pages.map((page) => t(page.labelKey)).join(", ")} />
            </InfoBox>
          </div>

          {demo ? (
            <p className={PENGGUNA.actionHelp}>{t("pengguna.panel.demo_note")}</p>
          ) : (
            <div className={PENGGUNA.actions}>
              {actions.canEdit ? (
                <Button variant="outline" size="lg" disabled={busy != null} onClick={startEdit}>
                  {t("pengguna.action.edit")}
                </Button>
              ) : null}
              {actions.canReactivate ? (
                <Button
                  variant="outline"
                  size="lg"
                  disabled={busy != null && busy !== "reactivate"}
                  busy={busy === "reactivate"}
                  busyLabel={t("pengguna.busy")}
                  onClick={() => (powerful ? askForPin("reactivate") : void reactivate())}
                >
                  {t("pengguna.action.reactivate")}
                </Button>
              ) : null}
              {actions.canDeactivate ? (
                <ConfirmDialog
                  title={t("pengguna.deactivate.title", { name: row.name })}
                  description={t("pengguna.deactivate.confirm")}
                  confirmLabel={t("pengguna.deactivate.yes")}
                  cancelLabel={t("pengguna.deactivate.cancel")}
                  danger
                  onConfirm={deactivate}
                  fallbackId={titleId}
                >
                  <Button variant="outline" size="lg" disabled={busy != null} className="text-danger-text">
                    {t("pengguna.action.deactivate")}
                  </Button>
                </ConfirmDialog>
              ) : null}
              {actions.canResetPin ? (
                <>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy != null && busy !== "reset"}
                    busy={busy === "reset"}
                    busyLabel={t("pengguna.reset.busy")}
                    onClick={() => (powerful ? askForPin("reset") : void resetPin())}
                    aria-describedby={fieldId("reset-help")}
                  >
                    {t("pengguna.reset.button")}
                  </Button>
                  <p id={fieldId("reset-help")} className={PENGGUNA.actionHelp}>
                    {t(row.needsPin ? "pengguna.reset.help_needs_pin" : "pengguna.reset.help", { name: firstName })}
                  </p>
                </>
              ) : null}
              {actions.pinByEmail ? (
                <p className={PENGGUNA.actionHelp}>{t("pengguna.reset.by_email", { name: firstName })}</p>
              ) : null}
              {actions.canUnlock ? (
                <>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy != null && busy !== "unlock"}
                    busy={busy === "unlock"}
                    busyLabel={t("pengguna.busy")}
                    onClick={() =>
                      void perform("unlock", () => server.unlock(row.id), t("pengguna.done.unlocked", { name: row.name }))
                    }
                    aria-describedby={fieldId("unlock-help")}
                  >
                    {t("pengguna.action.unlock")}
                  </Button>
                  <p id={fieldId("unlock-help")} className={PENGGUNA.actionHelp}>
                    {t("pengguna.action.unlock_help")}
                  </p>
                </>
              ) : null}
              {actions.isSelf ? <p className={PENGGUNA.actionHelp}>{t("pengguna.action.self_note")}</p> : null}
            </div>
          )}
        </>
      )}

      {confirming ? (
        <ReauthSheet
          title={t("pengguna.grant.title")}
          submitLabel={confirmations[confirming].label}
          twoFactorEnabled={selfTwoFactor}
          submitting={busy === confirming}
          error={message?.kind === "error" ? t(`pengguna.error.${message.code}`) : null}
          refused={message?.kind === "error" && message.code === "wrong_pin"}
          onClose={() => setConfirming(null)}
          onConfirm={(credentials) => void confirmations[confirming].run(credentials)}
        >
          {confirming === "save" && givesFullAccess(changes.role)
            ? t("pengguna.grant.note", { name: row.name, role: roleLabel(t, form.role) })
            : t("pengguna.grant.note_account", { name: row.name, role: roleLabel(t, row.role) })}
          {confirming === "save" && needsBranch(row.role)
            ? ` ${t("pengguna.grant.note_new_pin", { name: firstName })}`
            : null}
        </ReauthSheet>
      ) : null}
    </>
  );
}

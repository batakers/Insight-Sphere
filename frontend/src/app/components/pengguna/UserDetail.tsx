"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { Check, ChevronDown, Lock, X } from "lucide-react";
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
  needsBranch,
  NAME_MAX_LENGTH,
  openablePages,
  PHONE_MAX_LENGTH,
  ROLE_ORDER,
  userActions,
  type EditFieldError,
  type EditForm,
  type PenggunaErrorCode,
  type UserRow,
} from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { routes } from "@/app/routes";
import { ConfirmBox } from "./ConfirmBox";
import { ShareLink } from "./ShareLink";
import { branchLabel, roleLabel, scopeLabel, UserAvatar } from "./UserTable";

export interface UserDetailProps {
  row: UserRow;
  /** The signed-in admin; null until loaded (role change and deactivation stay closed). */
  selfId: string | null;
  /** null until the branch list loaded. */
  branches: PenggunaBranch[] | null;
  server: PenggunaActions;
  /** Sample data: nothing is sent to the server, so the actions are not shown. */
  demo: boolean;
  onClose: () => void;
  /** Inside the sheet the heading is the dialog title. */
  inDialog: boolean;
  titleId: string;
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

function Box({ label, children, help }: { label: string; children: ReactNode; help?: string | null }) {
  return (
    <div className={PENGGUNA.box}>
      <p className={PENGGUNA.boxLabel}>{label}</p>
      {children}
      {help ? <p className={PENGGUNA.boxHelp}>{help}</p> : null}
    </div>
  );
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
export function UserDetail({ row, selfId, branches, server, demo, onClose, inDialog, titleId }: UserDetailProps) {
  const { t, lang } = useTranslation();
  const actions = userActions(row, selfId);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<EditForm>(() => editFormFrom(row));
  const [showErrors, setShowErrors] = useState(false);
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<Message>(null);
  const [resetLink, setResetLink] = useState<PinResetLink | null>(null);

  const firstName = row.name.split(/\s+/)[0] || row.name;
  const pages = openablePages(buildNavMenu(routes, row.role), NAV_PROFILE);
  const resetExpires = resetLink ? formatHistoryTime(resetLink.expires_at, lang) : "";

  const changes = editChanges(row, form, actions.isSelf);
  const hasChanges = Object.keys(changes).length > 0;
  const errors = showErrors ? editFormErrors(form) : {};
  const branchOptions = editBranchOptions(branches ?? [], row.storeNbr);

  /** Run one server call; the message is set only from its answer. */
  async function perform<T>(kind: Exclude<Busy, null>, call: () => Promise<PenggunaResult<T>>, done: string) {
    setBusy(kind);
    setMessage(null);
    const result = await call();
    setBusy(null);
    if (result.ok) {
      setMessage({ kind: "done", text: done });
      return true;
    }
    setMessage({ kind: "error", code: classifyUserError(result.failure) });
    return false;
  }

  const startEdit = () => {
    setForm(editFormFrom(row));
    setShowErrors(false);
    setConfirmingDeactivate(false);
    setMessage(null);
    setEditing(true);
  };

  const edit = (patch: Partial<EditForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    if (message?.kind === "error") setMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !hasChanges) return;
    setShowErrors(true);
    if (Object.keys(editFormErrors(form)).length > 0) return;
    const saved = await perform("save", () => server.update(row.id, changes), t("pengguna.done.saved"));
    if (saved) {
      setEditing(false);
      setShowErrors(false);
    }
  };

  const deactivate = async () => {
    const done = await perform("deactivate", () => server.deactivate(row.id), t("pengguna.done.deactivated", { name: row.name }));
    if (done) setConfirmingDeactivate(false);
  };

  const resetPin = async () => {
    setBusy("reset");
    setMessage(null);
    const result = await server.resetPin(row.id);
    setBusy(null);
    if (result.ok) setResetLink(result.data);
    else setMessage({ kind: "error", code: classifyUserError(result.failure) });
  };

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={PENGGUNA.panelTitle}>
      {row.name}
    </h2>
  );

  const nameError = errors.fullName ? t(fieldErrorKey("fullName", errors.fullName)) : null;
  const branchError = errors.storeNbr ? t(fieldErrorKey("storeNbr", errors.storeNbr)) : null;
  const emailError = errors.email ? t(fieldErrorKey("email", errors.email)) : null;
  const phoneError = errors.phone ? t(fieldErrorKey("phone", errors.phone)) : null;
  const fieldId = (name: string) => `${titleId}-${name}`;

  return (
    <>
      <div className={PENGGUNA.panelHead}>
        <div className={PENGGUNA.identity}>
          <UserAvatar initial={row.initial} large />
          <div className="min-w-0">
            {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
            <p className={PENGGUNA.panelMeta}>
              {roleLabel(t, row.role)} · {branchLabel(t, row.branch)}
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label={t("pengguna.panel.close")} className={PENGGUNA.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      <div className={PENGGUNA.chips}>
        <span className={cn(PENGGUNA.chipBase, row.active ? PENGGUNA.chipGood : PENGGUNA.chipPlain)}>
          {row.active ? t("pengguna.status.active") : t("pengguna.status.inactive")}
        </span>
        {row.locked && row.active ? (
          <span className={cn(PENGGUNA.chipBase, PENGGUNA.statusLocked)}>{t("pengguna.status.locked")}</span>
        ) : null}
        {actions.isSelf ? (
          <span className={cn(PENGGUNA.chipBase, PENGGUNA.chipPlain)}>{t("pengguna.panel.self")}</span>
        ) : null}
      </div>

      {message?.kind === "done" ? (
        <p role="status" className={PENGGUNA.saved}>
          <span aria-hidden="true" className={PENGGUNA.savedIcon}>
            <Check className={SIZE.iconSm} />
          </span>
          {message.text}
        </p>
      ) : null}
      {message?.kind === "error" ? (
        <p role="alert" className={PENGGUNA.formError}>
          {t(`pengguna.error.${message.code}`)}
        </p>
      ) : null}

      {editing ? (
        <form noValidate onSubmit={handleSubmit} className={PENGGUNA.form} aria-label={t("pengguna.edit.title")}>
          <div>
            <label htmlFor={fieldId("name")} className={PENGGUNA.label}>
              {t("pengguna.edit.name")}
            </label>
            <input
              id={fieldId("name")}
              type="text"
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
            {actions.canChangeRole ? (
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
            ) : (
              <>
                <p id={fieldId("role")} className={PENGGUNA.readonly}>
                  <Lock className={SIZE.iconSm} aria-hidden="true" />
                  {roleLabel(t, row.role)}
                </p>
                <p className={PENGGUNA.fieldHelp}>{t("pengguna.edit.role_self")}</p>
              </>
            )}
          </div>

          <div>
            <label htmlFor={fieldId("branch")} className={PENGGUNA.label}>
              {t("pengguna.edit.branch")}
            </label>
            {needsBranch(actions.isSelf ? row.role : form.role) ? (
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
                  {branchOptions.map((option) => {
                    const name = option.name ?? t("pengguna.branch.number", { nbr: option.storeNbr });
                    return (
                      <option key={option.storeNbr} value={String(option.storeNbr)}>
                        {option.inactive ? t("pengguna.branch.inactive", { name }) : name}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className={PENGGUNA.selectInputIcon} aria-hidden="true" />
                {branchError ? (
                  <p id={fieldId("branch-error")} className={PENGGUNA.fieldError}>
                    {branchError}
                  </p>
                ) : null}
              </div>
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
              {t("pengguna.edit.email")}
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
                {t("pengguna.edit.email_help")}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={fieldId("phone")} className={PENGGUNA.label}>
              {t("pengguna.edit.phone")}
            </label>
            <input
              id={fieldId("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={PHONE_MAX_LENGTH}
              value={form.phone}
              onChange={(event) => edit({ phone: event.target.value })}
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={phoneError ? fieldId("phone-error") : undefined}
              className={PENGGUNA.input}
            />
            {phoneError ? (
              <p id={fieldId("phone-error")} className={PENGGUNA.fieldError}>
                {phoneError}
              </p>
            ) : null}
          </div>

          <div className={PENGGUNA.formActions}>
            <button type="submit" disabled={busy != null || !hasChanges} className={PENGGUNA.primaryButton}>
              {busy === "save" ? t("pengguna.busy") : t("pengguna.edit.save")}
            </button>
            <button
              type="button"
              disabled={busy != null}
              onClick={() => {
                setEditing(false);
                setMessage(null);
              }}
              className={PENGGUNA.actionButton}
            >
              {t("pengguna.edit.cancel")}
            </button>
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
                message={t("pengguna.reset.message", { name: firstName, link: resetLink.link, time: resetExpires })}
                help={t("pengguna.reset.link_help", { time: resetExpires })}
                focusOnMount
              />
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Box label={t("pengguna.panel.username")}>
                <p className={PENGGUNA.boxMono}>@{row.username}</p>
              </Box>
              <Box label={t("pengguna.panel.two_factor")}>
                <p className={PENGGUNA.boxValue}>
                  {row.twoFactor ? t("pengguna.panel.two_factor_on") : t("pengguna.panel.two_factor_off")}
                </p>
              </Box>
            </div>
            <Box label={t("pengguna.table.last_login")}>
              <p className={cn(PENGGUNA.boxValue, !row.lastLoginAt && PENGGUNA.noValue)}>
                {row.lastLoginAt ? formatHistoryTime(row.lastLoginAt, lang) : t("pengguna.last_login.never")}
              </p>
            </Box>
            <Box label={t("pengguna.panel.email")}>
              <p className={cn(PENGGUNA.boxValue, !row.email && PENGGUNA.noValue)}>
                {row.email ?? t("pengguna.panel.not_filled")}
              </p>
            </Box>
            <Box label={t("pengguna.panel.phone")}>
              <p className={cn(PENGGUNA.boxValue, !row.phone && PENGGUNA.noValue)}>
                {row.phone ?? t("pengguna.panel.not_filled")}
              </p>
            </Box>
            <Box label={t("pengguna.panel.pages", { name: firstName })} help={scopeLabel(t, row.branch)}>
              <p className={PENGGUNA.boxValue}>{pages.map((page) => t(page.labelKey)).join(", ")}</p>
            </Box>
          </div>

          {demo ? (
            <p className={PENGGUNA.actionHelp}>{t("pengguna.panel.demo_note")}</p>
          ) : confirmingDeactivate ? (
            <ConfirmBox
              question={t("pengguna.deactivate.confirm", { name: row.name })}
              confirmLabel={busy === "deactivate" ? t("pengguna.busy") : t("pengguna.deactivate.yes")}
              cancelLabel={t("pengguna.deactivate.cancel")}
              disabled={busy != null}
              onConfirm={() => void deactivate()}
              onCancel={() => setConfirmingDeactivate(false)}
            />
          ) : (
            <div className={PENGGUNA.actions}>
              {actions.canEdit ? (
                <button type="button" disabled={busy != null} onClick={startEdit} className={PENGGUNA.actionButton}>
                  {t("pengguna.action.edit")}
                </button>
              ) : null}
              {actions.canReactivate ? (
                <button
                  type="button"
                  disabled={busy != null}
                  onClick={() =>
                    void perform(
                      "reactivate",
                      () => server.reactivate(row.id),
                      t("pengguna.done.reactivated", { name: row.name }),
                    )
                  }
                  className={PENGGUNA.actionButton}
                >
                  {busy === "reactivate" ? t("pengguna.busy") : t("pengguna.action.reactivate")}
                </button>
              ) : null}
              {actions.canDeactivate ? (
                <button
                  type="button"
                  disabled={busy != null}
                  onClick={() => {
                    setMessage(null);
                    setConfirmingDeactivate(true);
                  }}
                  className={cn(PENGGUNA.actionButton, PENGGUNA.dangerText)}
                >
                  {t("pengguna.action.deactivate")}
                </button>
              ) : null}
              {actions.canResetPin ? (
                <>
                  <button
                    type="button"
                    disabled={busy != null}
                    onClick={() => void resetPin()}
                    aria-describedby={fieldId("reset-help")}
                    className={PENGGUNA.actionButton}
                  >
                    {busy === "reset" ? t("pengguna.reset.busy") : t("pengguna.reset.button")}
                  </button>
                  <p id={fieldId("reset-help")} className={PENGGUNA.actionHelp}>
                    {t("pengguna.reset.help", { name: firstName })}
                  </p>
                </>
              ) : null}
              {actions.pinByEmail ? (
                <p className={PENGGUNA.actionHelp}>{t("pengguna.reset.by_email", { name: firstName })}</p>
              ) : null}
              {actions.canUnlock ? (
                <>
                  <button
                    type="button"
                    disabled={busy != null}
                    onClick={() =>
                      void perform("unlock", () => server.unlock(row.id), t("pengguna.done.unlocked", { name: row.name }))
                    }
                    aria-describedby={fieldId("unlock-help")}
                    className={PENGGUNA.actionButton}
                  >
                    {busy === "unlock" ? t("pengguna.busy") : t("pengguna.action.unlock")}
                  </button>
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
    </>
  );
}

"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import type { PenggunaActions } from "@/app/hooks/usePenggunaData";
import { useTranslation } from "@/app/i18n";
import { buildNavMenu, NAV_PROFILE } from "@/app/lib/nav-menu";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { classifyUserError, openablePages, type InviteRow, type PenggunaErrorCode } from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { routes } from "@/app/routes";
import { ConfirmBox } from "./ConfirmBox";
import { ShareLink } from "./ShareLink";
import { branchLabel, roleLabel, scopeLabel, UserAvatar } from "./UserTable";

interface InviteDetailProps {
  row: InviteRow;
  server: Pick<PenggunaActions, "revokeInvite">;
  /** The form just made this invite: say so and move the focus to the link. */
  justCreated: boolean;
  onClose: () => void;
  /** The server cancelled the invite, so its row is gone. */
  onRevoked: (name: string) => void;
  inDialog: boolean;
  titleId: string;
}

/**
 * One waiting invite (board Pengguna, right panel): its three steps, the link
 * to send, the email (if any), what the employee will be able to open, and
 * "Batalkan undangan" behind a confirmation. Whether the message was sent in
 * WhatsApp is not known here, so the steps do not claim it.
 */
export function InviteDetail({ row, server, justCreated, onClose, onRevoked, inDialog, titleId }: InviteDetailProps) {
  const { t, lang } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PenggunaErrorCode | null>(null);

  const firstName = row.hasFullName ? (row.name.split(/\s+/)[0] ?? row.name) : row.name;
  const created = formatHistoryTime(row.createdAt, lang);
  const expires = formatHistoryTime(row.expiresAt, lang);
  const pages = openablePages(buildNavMenu(routes, row.role), NAV_PROFILE);

  const revoke = async () => {
    setBusy(true);
    setError(null);
    const result = await server.revokeInvite(row.id);
    setBusy(false);
    if (result.ok) onRevoked(row.name);
    else setError(classifyUserError(result.failure));
  };

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={PENGGUNA.panelTitle}>
      {row.name}
    </h2>
  );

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
        <span className={cn(PENGGUNA.chipBase, PENGGUNA.chipPlain)}>{t("pengguna.invite.waiting")}</span>
        <span className={cn(PENGGUNA.chipBase, PENGGUNA.chipPlain)}>{t("pengguna.invite.valid_until", { time: expires })}</span>
      </div>

      {error ? (
        <p role="alert" className={PENGGUNA.formError}>
          {t(`pengguna.error.${error}`)}
        </p>
      ) : null}

      <div className={PENGGUNA.boxes}>
        <ShareLink
          label={justCreated ? t("pengguna.invite.link_ready", { name: firstName }) : t("pengguna.invite.link")}
          link={row.link}
          message={t("pengguna.invite.message", {
            name: firstName,
            role: roleLabel(t, row.role).toLocaleLowerCase(lang === "ID" ? "id" : "en"),
            link: row.link,
            time: expires,
          })}
          help={t("pengguna.invite.link_help")}
          focusOnMount={justCreated}
        />

        <ol aria-label={t("pengguna.invite.steps")} className={PENGGUNA.steps}>
          <li className={PENGGUNA.step}>
            <span aria-hidden="true" className={cn(PENGGUNA.stepDot, PENGGUNA.stepDone)} />
            {row.inviterName
              ? t("pengguna.invite.step_created_by", { time: created, name: row.inviterName })
              : t("pengguna.invite.step_created", { time: created })}
          </li>
          <li className={PENGGUNA.step}>
            <span aria-hidden="true" className={PENGGUNA.stepDot} />
            {t("pengguna.invite.step_account", { name: firstName })}
          </li>
          <li className={cn(PENGGUNA.step, PENGGUNA.muted)}>
            <span aria-hidden="true" className={PENGGUNA.stepDot} />
            {t("pengguna.invite.step_expires", { time: expires })}
          </li>
        </ol>

        <div className={PENGGUNA.box}>
          <p className={PENGGUNA.boxLabel}>{t("pengguna.panel.email")}</p>
          <p className={cn(PENGGUNA.boxValue, !row.email && PENGGUNA.noValue)}>
            {row.email ?? t("pengguna.panel.not_filled")}
          </p>
          {row.emailStatus === "queued" ? (
            <p className={PENGGUNA.boxHelp}>{t("pengguna.invite.email_queued")}</p>
          ) : row.emailStatus === "not_configured" ? (
            <p className={PENGGUNA.boxHelp}>{t("pengguna.invite.email_not_configured")}</p>
          ) : null}
        </div>

        <div className={PENGGUNA.box}>
          <p className={PENGGUNA.boxLabel}>{t("pengguna.panel.pages", { name: firstName })}</p>
          <p className={PENGGUNA.boxValue}>{pages.map((page) => t(page.labelKey)).join(", ")}</p>
          <p className={PENGGUNA.boxHelp}>{scopeLabel(t, row.branch)}</p>
        </div>
      </div>

      {confirming ? (
        <ConfirmBox
          question={t("pengguna.invite.cancel_confirm", { name: row.name })}
          confirmLabel={busy ? t("pengguna.busy") : t("pengguna.invite.cancel_yes")}
          cancelLabel={t("pengguna.invite.cancel_no")}
          disabled={busy}
          onConfirm={() => void revoke()}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <div className={PENGGUNA.actions}>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            className={cn(PENGGUNA.actionButton, PENGGUNA.dangerText)}
          >
            {t("pengguna.invite.cancel")}
          </button>
        </div>
      )}
    </>
  );
}

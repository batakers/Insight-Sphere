"use client";

import { useState } from "react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import type { PenggunaActions } from "@/app/hooks/usePenggunaData";
import type { PendingInvite } from "@/app/lib/auth-client";
import { useTranslation } from "@/app/i18n";
import { buildNavMenu, NAV_PROFILE } from "@/app/lib/nav-menu";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { classifyUserError, givesFullAccess, openablePages, type InviteRow, type PenggunaErrorCode } from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";
import { routes } from "@/app/routes";
import { ConfirmDialog } from "../ConfirmDialog";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { ReauthSheet, type ReauthCredentials } from "../profil/ReauthSheet";
import { Timeline, TimelineStep } from "../Timeline";
import { InfoBox, InfoValue } from "./InfoBox";
import { ShareLink } from "./ShareLink";
import { branchLabel, roleLabel, scopeLabel, UserAvatar } from "./UserTable";

interface InviteDetailProps extends PanelFrame {
  row: InviteRow;
  server: Pick<PenggunaActions, "inviteLink" | "revokeInvite">;
  /** The form just made this invite: say so and move the focus to the link. */
  created: PendingInvite | null;
  /** The signed-in admin uses 2FA, so showing a link again asks for a code too. */
  selfTwoFactor: boolean;
  onClose: () => void;
  /** The server cancelled the invite, so its row is gone. */
  onRevoked: (name: string) => void;
}

/**
 * One waiting invite (board Pengguna, right panel): its three steps, the link
 * to send, the email (if any), what the employee will be able to open, and
 * "Batalkan undangan" behind a confirmation. Whether the message was sent in
 * WhatsApp is not known here, so the steps do not claim it. The link of an
 * owner or admin invite shows right after it was made; later it asks for the PIN.
 */
export function InviteDetail({
  row,
  server,
  created: justMade,
  selfTwoFactor,
  onClose,
  onRevoked,
  inDialog,
  titleId,
}: InviteDetailProps) {
  const { t, lang } = useTranslation();
  const [error, setError] = useState<PenggunaErrorCode | null>(null);
  const [shownLink, setShownLink] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [asking, setAsking] = useState(false);
  const link = row.link ?? justMade?.link ?? shownLink;

  const firstName = row.hasFullName ? (row.name.split(/\s+/)[0] ?? row.name) : row.name;
  const created = formatHistoryTime(row.createdAt, lang);
  const expires = formatHistoryTime(row.expiresAt, lang);
  const pages = openablePages(buildNavMenu(routes, row.role), NAV_PROFILE);

  const revoke = async () => {
    setError(null);
    const result = await server.revokeInvite(row.id);
    if (result.ok) onRevoked(row.name);
    else setError(classifyUserError(result.failure));
  };

  const showLink = async (credentials: ReauthCredentials) => {
    setAsking(true);
    setError(null);
    const result = await server.inviteLink(row.id, credentials);
    setAsking(false);
    if (result.ok) {
      setShownLink(result.data.link);
      setConfirming(false);
    } else setError(classifyUserError(result.failure));
  };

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
        <Badge>{t("pengguna.invite.waiting")}</Badge>
        <Badge>{t("pengguna.invite.valid_until", { time: expires })}</Badge>
      </div>

      {error && !confirming ? <ErrorNote>{t(`pengguna.error.${error}`)}</ErrorNote> : null}

      <div className={PENGGUNA.boxes}>
        {link ? (
          <ShareLink
            label={justMade ? t("pengguna.invite.link_ready", { name: firstName }) : t("pengguna.invite.link")}
            link={link}
            message={
              givesFullAccess(row.role)
                ? null
                : t("pengguna.invite.message", {
                    name: firstName,
                    role: roleLabel(t, row.role).toLocaleLowerCase(lang === "ID" ? "id" : "en"),
                    link,
                    time: expires,
                  })
            }
            help={t(givesFullAccess(row.role) ? "pengguna.share.copy_only" : "pengguna.invite.link_help")}
            focusOnMount={justMade != null || shownLink != null}
          />
        ) : (
          <InfoBox label={t("pengguna.invite.link")} help={t("pengguna.invite.link_hidden", { role: roleLabel(t, row.role) })}>
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                setError(null);
                setConfirming(true);
              }}
            >
              {t("pengguna.invite.show_link")}
            </Button>
          </InfoBox>
        )}

        <InfoBox>
          <Timeline aria-label={t("pengguna.invite.steps")}>
            <TimelineStep
              title={
                row.inviterName
                  ? t("pengguna.invite.step_created_by", { time: created, name: row.inviterName })
                  : t("pengguna.invite.step_created", { time: created })
              }
            />
            <TimelineStep state="later" title={t("pengguna.invite.step_account", { name: firstName })} />
            <TimelineStep state="later" title={t("pengguna.invite.step_expires", { time: expires })} last />
          </Timeline>
        </InfoBox>

        <InfoBox
          label={t("pengguna.panel.email")}
          help={
            row.emailStatus === "queued"
              ? t("pengguna.invite.email_queued")
              : row.emailStatus === "not_configured"
                ? t("pengguna.invite.email_not_configured")
                : null
          }
        >
          <InfoValue value={row.email} empty={t("pengguna.panel.not_filled")} />
        </InfoBox>

        <InfoBox label={t("pengguna.panel.pages", { name: firstName })} help={scopeLabel(t, row.branch)}>
          <InfoValue value={pages.map((page) => t(page.labelKey)).join(", ")} />
        </InfoBox>
      </div>

      <div className={PENGGUNA.actions}>
        <ConfirmDialog
          title={t("pengguna.invite.cancel_title", { name: row.name })}
          description={t("pengguna.invite.cancel_confirm")}
          confirmLabel={t("pengguna.invite.cancel_yes")}
          cancelLabel={t("pengguna.invite.cancel_no")}
          danger
          onConfirm={revoke}
          fallbackId={titleId}
        >
          <Button variant="outline" size="lg" className="text-danger-text">
            {t("pengguna.invite.cancel")}
          </Button>
        </ConfirmDialog>
      </div>

      {confirming ? (
        <ReauthSheet
          title={t("pengguna.grant.title")}
          submitLabel={t("pengguna.invite.show_link")}
          twoFactorEnabled={selfTwoFactor}
          submitting={asking}
          error={error ? t(`pengguna.error.${error}`) : null}
          refused={error === "wrong_pin"}
          onClose={() => {
            setConfirming(false);
            setError(null);
          }}
          onConfirm={(credentials) => void showLink(credentials)}
        >
          {t("pengguna.invite.link_note", { name: row.name, role: roleLabel(t, row.role) })}
        </ReauthSheet>
      ) : null}
    </>
  );
}

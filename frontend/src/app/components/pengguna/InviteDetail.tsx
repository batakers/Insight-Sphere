"use client";

import { useState } from "react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import type { PenggunaActions } from "@/app/hooks/usePenggunaData";
import { useTranslation } from "@/app/i18n";
import { buildNavMenu, NAV_PROFILE } from "@/app/lib/nav-menu";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { classifyUserError, openablePages, type InviteRow, type PenggunaErrorCode } from "@/app/lib/pengguna-view";
import { formatHistoryTime } from "@/app/lib/profil-view";
import { routes } from "@/app/routes";
import { ErrorNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { Timeline, TimelineStep } from "../Timeline";
import { ConfirmBox } from "./ConfirmBox";
import { InfoBox, InfoValue } from "./InfoBox";
import { ShareLink } from "./ShareLink";
import { branchLabel, roleLabel, scopeLabel, UserAvatar } from "./UserTable";

interface InviteDetailProps extends PanelFrame {
  row: InviteRow;
  server: Pick<PenggunaActions, "revokeInvite">;
  /** The form just made this invite: say so and move the focus to the link. */
  justCreated: boolean;
  onClose: () => void;
  /** The server cancelled the invite, so its row is gone. */
  onRevoked: (name: string) => void;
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

      {error ? <ErrorNote>{t(`pengguna.error.${error}`)}</ErrorNote> : null}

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
          <Button
            variant="outline"
            size="lg"
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
            className="text-danger-text"
          >
            {t("pengguna.invite.cancel")}
          </Button>
        </div>
      )}
    </>
  );
}

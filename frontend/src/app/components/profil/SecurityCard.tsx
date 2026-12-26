"use client";

import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import { SavedNote } from "../Notes";

/** A change the server confirmed, shown once under the rows. */
export type SecurityNotice = "pin_changed" | "approval_pin_set" | "twofa_on" | "twofa_off";

interface SecurityCardProps {
  twoFactorEnabled: boolean;
  /** Akun demo: PIN dan 2FA tidak bisa diubah (SPEC 4.14). */
  locked?: boolean;
  notice: SecurityNotice | null;
  /** The PIN a supervisor types at the till; null for a role that cannot approve. */
  approvalPin: "set" | "missing" | null;
  onChangePin: () => void;
  onSetApprovalPin: () => void;
  onEnableTwoFactor: () => void;
  onDisableTwoFactor: () => void;
}

/**
 * Kartu "Keamanan" (papan Profil): PIN dengan "Ganti PIN", dan verifikasi 2
 * langkah dengan statusnya dari `GET /auth/me`. Tombolnya membuka lembar;
 * kartu ini sendiri tidak menyimpan apa pun.
 */
export function SecurityCard({
  twoFactorEnabled,
  locked = false,
  notice,
  approvalPin,
  onChangePin,
  onSetApprovalPin,
  onEnableTwoFactor,
  onDisableTwoFactor,
}: SecurityCardProps) {
  const { t } = useTranslation();

  return (
    <Card aria-labelledby="profil-security-title">
      <CardContent>
        <CardTitle id="profil-security-title">{t("profil.security.title")}</CardTitle>
        <div className={PROFIL.rows}>
          <div className={PROFIL.row}>
            <span className={PROFIL.rowText}>
              {t("profil.security.pin")}
              <span className={PROFIL.rowSub}>{t("profil.security.pin_help")}</span>
            </span>
            <Button variant="outline" onClick={onChangePin} disabled={locked}>
              {t("profil.security.change_pin")}
            </Button>
          </div>

          {approvalPin ? (
            <div className={PROFIL.row}>
              <span className={PROFIL.rowText}>
                {t("profil.security.approval")}
                <span className={PROFIL.rowSub}>{t("profil.security.approval_help")}</span>
              </span>
              <span className={PROFIL.rowEnd}>
                {approvalPin === "missing" ? <Badge variant="muted">{t("profil.security.approval_missing")}</Badge> : null}
                <Button variant="outline" onClick={onSetApprovalPin} disabled={locked}>
                  {t(approvalPin === "missing" ? "profil.security.approval_make" : "profil.security.approval_change")}
                </Button>
              </span>
            </div>
          ) : null}

          <div className={PROFIL.row}>
            <span className={PROFIL.rowText}>
              {t("profil.security.twofa")}
              <span className={PROFIL.rowSub}>{t("profil.security.twofa_help")}</span>
            </span>
            <span className={PROFIL.rowEnd}>
              <Badge variant={twoFactorEnabled ? "lime" : "muted"}>
                {twoFactorEnabled ? t("profil.security.twofa_on") : t("profil.security.twofa_off")}
              </Badge>
              <Button
                variant="outline"
                onClick={twoFactorEnabled ? onDisableTwoFactor : onEnableTwoFactor}
                disabled={locked}
              >
                {twoFactorEnabled ? t("profil.security.twofa_disable") : t("profil.security.twofa_enable")}
              </Button>
            </span>
          </div>
        </div>
        {notice ? <SavedNote className="mt-2">{t(`profil.security.notice.${notice}`)}</SavedNote> : null}
      </CardContent>
    </Card>
  );
}

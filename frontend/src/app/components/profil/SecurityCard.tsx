"use client";

import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import { SavedNote } from "./ProfilStates";

/** A change the server confirmed, shown once under the rows. */
export type SecurityNotice = "pin_changed" | "twofa_on" | "twofa_off";

interface SecurityCardProps {
  twoFactorEnabled: boolean;
  /** Akun demo: PIN dan 2FA tidak bisa diubah (SPEC 4.14). */
  locked?: boolean;
  notice: SecurityNotice | null;
  onChangePin: () => void;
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
  onChangePin,
  onEnableTwoFactor,
  onDisableTwoFactor,
}: SecurityCardProps) {
  const { t } = useTranslation();

  return (
    <section aria-labelledby="profil-security-title" className={PROFIL.card}>
      <h2 id="profil-security-title" className={PROFIL.cardTitle}>
        {t("profil.security.title")}
      </h2>
      <div className={PROFIL.rows}>
        <div className={PROFIL.row}>
          <span className={PROFIL.rowText}>
            {t("profil.security.pin")}
            <span className={PROFIL.rowSub}>{t("profil.security.pin_help")}</span>
          </span>
          <button type="button" onClick={onChangePin} disabled={locked} className={PROFIL.outlineButton}>
            {t("profil.security.change_pin")}
          </button>
        </div>

        <div className={PROFIL.row}>
          <span className={PROFIL.rowText}>
            {t("profil.security.twofa")}
            <span className={PROFIL.rowSub}>{t("profil.security.twofa_help")}</span>
          </span>
          <span className={PROFIL.rowEnd}>
            <span className={twoFactorEnabled ? PROFIL.tagOn : PROFIL.tagOff}>
              {twoFactorEnabled ? t("profil.security.twofa_on") : t("profil.security.twofa_off")}
            </span>
            {twoFactorEnabled ? (
              <button type="button" onClick={onDisableTwoFactor} disabled={locked} className={PROFIL.outlineButton}>
                {t("profil.security.twofa_disable")}
              </button>
            ) : (
              <button type="button" onClick={onEnableTwoFactor} disabled={locked} className={PROFIL.outlineButton}>
                {t("profil.security.twofa_enable")}
              </button>
            )}
          </span>
        </div>
      </div>
      {notice ? (
        <div className="mt-2">
          <SavedNote>{t(`profil.security.notice.${notice}`)}</SavedNote>
        </div>
      ) : null}
    </section>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import { SharpWords } from "@/app/components/motion/SharpWords";
import { Button } from "@/app/components/ui/button";
import { ChangePinSheet } from "@/app/components/profil/ChangePinSheet";
import { TwoFactorSetupSheet } from "@/app/components/profil/TwoFactorSetupSheet";
import { useAuth, type User } from "@/app/context/AuthContext";
import { useProfilActions } from "@/app/hooks/useProfilActions";
import { useTranslation } from "@/app/i18n";
import type { SecureStep } from "@/app/lib/auth-client";
import { AUTH } from "@/app/lib/auth-screen";
import { givesFullAccess } from "@/app/lib/pengguna-view";
import { AuthScreen } from "./AuthScreen";

/**
 * Akun yang PIN-nya tidak lagi memenuhi aturan, atau admin tanpa 2FA (SPEC 4.12).
 * Server menolak semua halaman sampai itu dibereskan, jadi hanya layar ini yang
 * tampil. Lembar yang masih terbuka menahan pindah halaman: kode cadangan 2FA
 * hanya tampil sekali, tepat setelah akunnya aman.
 */
export function SecureAccountGate({ user, children }: { user: User; children: ReactNode }) {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const actions = useProfilActions();
  const [sheet, setSheet] = useState<SecureStep | null>(null);
  const step = user.secureSteps[0];

  if (!step && !sheet) return <>{children}</>;

  const shown = step ?? sheet;
  const fullAccess = givesFullAccess(user.role);
  const body = shown === "pin" && !fullAccess ? "auth.secure.pin.body_staff" : `auth.secure.${shown}.body`;
  const close = () => setSheet(null);

  return (
    <div className="h-full w-full overflow-y-auto">
      <AuthScreen tagline={t("auth.secure.tagline")}>
        <div>
          <h1 className={AUTH.title}>
            <SharpWords text={t(`auth.secure.${shown}.title`)} />
          </h1>
          <p className={AUTH.subtitle}>{t(body)}</p>
        </div>
        <Button size="xl" onClick={() => setSheet(shown)}>
          {t(`auth.secure.${shown}.action`)}
        </Button>
        <Button variant="outline" size="xl" onClick={() => void logout()}>
          {t("auth.secure.sign_out")}
        </Button>
      </AuthScreen>

      {sheet === "pin" ? (
        <ChangePinSheet
          fullAccess={fullAccess}
          twoFactorEnabled={user.twoFactorEnabled}
          onClose={close}
          onSubmit={actions.changePin}
          onChanged={close}
        />
      ) : null}
      {sheet === "2fa" ? (
        <TwoFactorSetupSheet
          username={user.username}
          onClose={close}
          startSetup={actions.startTwoFactorSetup}
          verifySetup={actions.verifyTwoFactorSetup}
        />
      ) : null}
    </div>
  );
}

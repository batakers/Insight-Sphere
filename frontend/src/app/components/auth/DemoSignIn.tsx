"use client";

import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { AUTH } from "@/app/lib/auth-screen";
import { DEMO_ROLES, type DemoRole } from "@/app/lib/demo-account";

interface DemoSignInProps {
  submitting: boolean;
  onPick: (role: DemoRole) => void;
}

/** Masuk tanpa PIN sebagai salah satu akun demo. Hanya tampil di lingkungan demo (SPEC 4.14). */
export function DemoSignIn({ submitting, onPick }: DemoSignInProps) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="demo-signin-title" className={AUTH.demo}>
      <div>
        <h2 id="demo-signin-title" className={AUTH.demoTitle}>
          {t("auth.demo.title")}
        </h2>
        <p className={AUTH.demoHelp}>{t("auth.demo.help")}</p>
      </div>
      <div className={AUTH.demoButtons}>
        {DEMO_ROLES.map((role) => (
          <Button
            key={role}
            variant="outline"
            size="xl"
            disabled={submitting}
            onClick={() => onPick(role)}
            className="text-body font-normal"
          >
            {t(`auth.demo.${role}`)}
          </Button>
        ))}
      </div>
    </section>
  );
}

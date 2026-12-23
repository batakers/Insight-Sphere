"use client";

import { LogOut } from "lucide-react";
import { PROFIL } from "@/app/lib/profil-ui";
import { SIZE } from "@/app/lib/spacing";

type SettingsPanelProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
};

type LogoutSettingsPanelProps = SettingsPanelProps & {
  onBack: () => void;
  onLogout: () => Promise<void>;
};

/** Tab Keluar di Pengaturan, dengan susunan yang sama seperti dua tab lainnya. */
export function LogoutSettingsPanel({ t, onBack, onLogout }: LogoutSettingsPanelProps) {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6 md:p-8">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bg-muted text-action-ink">
          <LogOut className={SIZE.iconMd} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="m-0 text-title font-medium text-text-primary">{t("set.logout.title")}</h3>
          <p className="mt-1 mb-0 text-body text-text-secondary">{t("set.logout.desc")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={() => void onLogout()} className={PROFIL.primaryButton}>
          {t("set.logout.confirm")}
        </button>
        <button type="button" onClick={onBack} className={PROFIL.secondaryButton}>
          {t("set.logout.cancel")}
        </button>
      </div>
    </div>
  );
}

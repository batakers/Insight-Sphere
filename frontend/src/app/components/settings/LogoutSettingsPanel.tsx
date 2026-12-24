"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { SettingsPanel } from "./SettingsPanel";

interface LogoutSettingsPanelProps {
  onBack: () => void;
  onLogout: () => Promise<void>;
}

/** Tab Keluar di Pengaturan, dengan susunan yang sama seperti dua tab lainnya. */
export function LogoutSettingsPanel({ onBack, onLogout }: LogoutSettingsPanelProps) {
  const { t } = useTranslation();
  return (
    <SettingsPanel icon={LogOut} title={t("set.logout.title")} body={t("set.logout.desc")}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button size="lg" onClick={() => void onLogout()}>
          {t("set.logout.confirm")}
        </Button>
        <Button variant="outline" size="lg" onClick={onBack}>
          {t("set.logout.cancel")}
        </Button>
      </div>
    </SettingsPanel>
  );
}

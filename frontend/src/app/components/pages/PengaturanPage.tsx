"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { useAuth } from "@/app/context/AuthContext";
import { useTranslation } from "@/app/i18n";
import { cn } from "@/app/lib/utils";
import { PENGATURAN } from "@/app/lib/pengaturan-ui";
import { PROFIL } from "@/app/lib/profil-ui";
import { SettingsShellSkeleton } from "@/app/components/Skeletons";

type SettingsTab = "profile" | "security" | "logout";

const settingsPanelLoading = () => <SettingsShellSkeleton />;

const ProfileSettingsPanel = dynamic(
  () => import("@/app/components/settings/ProfileSettingsPanel").then((mod) => mod.ProfileSettingsPanel),
  { loading: settingsPanelLoading }
);
const SecuritySettingsPanel = dynamic(
  () => import("@/app/components/settings/SecuritySettingsPanel").then((mod) => mod.SecuritySettingsPanel),
  { loading: settingsPanelLoading }
);
const LogoutSettingsPanel = dynamic(
  () => import("@/app/components/settings/LogoutSettingsPanel").then((mod) => mod.LogoutSettingsPanel),
  { loading: settingsPanelLoading }
);

/**
 * Pengaturan hanya menampilkan yang sudah tersambung (SPEC 4.10): data diri dan
 * keamanan sebagai tautan ke Profil, dan keluar. Toko dan struk, notifikasi,
 * AI, dan WhatsApp menyusul setelah tabel dan API pengaturannya ada.
 */
export function PengaturanPage() {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");

  const handleGoBack = useCallback(() => setActiveTab("profile"), []);

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "profile", label: t("set.tab.profile") },
    { id: "security", label: t("set.tab.security") },
    { id: "logout", label: t("set.tab.logout") },
  ];

  return (
    <div className={PROFIL.page}>
      <h1 className={PROFIL.title}>{t("set.header")}</h1>

      <div role="tablist" aria-label={t("set.aria.navigation")} className={PENGATURAN.tabs}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            id={`tab-${tab.id}`}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={cn(PENGATURAN.tab, activeTab === tab.id && PENGATURAN.tabActive)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className={PENGATURAN.card}
      >
        {activeTab === "profile" && <ProfileSettingsPanel t={t} />}
        {activeTab === "security" && <SecuritySettingsPanel t={t} />}
        {activeTab === "logout" && <LogoutSettingsPanel t={t} onBack={handleGoBack} onLogout={logout} />}
      </div>
    </div>
  );
}

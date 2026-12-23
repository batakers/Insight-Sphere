"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { useAuth } from "@/app/context/AuthContext";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";
import { cn } from "@/app/lib/utils";
import { PENGATURAN } from "@/app/lib/pengaturan-ui";
import { PROFIL } from "@/app/lib/profil-ui";
import { SettingsShellSkeleton } from "@/app/components/Skeletons";

type SettingsTab = "store" | "whatsapp" | "profile" | "security" | "logout";

const settingsPanelLoading = () => <SettingsShellSkeleton />;

const TokoStrukPanel = dynamic(
  () => import("@/app/components/settings/TokoStrukPanel").then((mod) => mod.TokoStrukPanel),
  { loading: settingsPanelLoading }
);
const WhatsappPanel = dynamic(
  () => import("@/app/components/settings/WhatsappPanel").then((mod) => mod.WhatsappPanel),
  { loading: settingsPanelLoading }
);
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
 * Pengaturan hanya menampilkan yang sudah tersambung (SPEC 4.10): toko, struk, dan
 * WhatsApp untuk admin dan pemilik, data diri dan keamanan sebagai tautan ke Profil,
 * dan keluar. Notifikasi dan AI menyusul setelah API-nya ada.
 */
export function PengaturanPage() {
  const { t } = useTranslation();
  const { logout, role } = useAuth();
  const canEditStore = hasRole(ROLE_SETS.adminOwner, role);
  const [pickedTab, setActiveTab] = useState<SettingsTab | null>(null);
  // Peran bisa berubah selama halaman terbuka (Mode Cermin).
  const forOwner = pickedTab === "store" || pickedTab === "whatsapp";
  const activeTab = pickedTab && (!forOwner || canEditStore) ? pickedTab : canEditStore ? "store" : "profile";

  const handleGoBack = useCallback(() => setActiveTab("profile"), []);

  const tabs: { id: SettingsTab; label: string }[] = [
    ...(canEditStore
      ? [
          { id: "store" as const, label: t("toko.tab") },
          { id: "whatsapp" as const, label: t("wa.tab") },
        ]
      : []),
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
        {activeTab === "store" && <TokoStrukPanel />}
        {activeTab === "whatsapp" && <WhatsappPanel />}
        {activeTab === "profile" && <ProfileSettingsPanel t={t} />}
        {activeTab === "security" && <SecuritySettingsPanel t={t} />}
        {activeTab === "logout" && <LogoutSettingsPanel t={t} onBack={handleGoBack} onLogout={logout} />}
      </div>
    </div>
  );
}

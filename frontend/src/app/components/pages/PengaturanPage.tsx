"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { RevealGroup, RevealTitle } from "@/app/components/motion/Reveal";
import { Card, CardContent } from "@/app/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useAuth } from "@/app/context/AuthContext";
import { hasRole, ROLE_SETS } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import { ListSkeleton } from "../ListCard";

type SettingsTab = "store" | "whatsapp" | "profile" | "security" | "logout";

function PanelLoading() {
  const { t } = useTranslation();
  return <ListSkeleton label={t("common.loading")} />;
}

const TokoStrukPanel = dynamic(
  () => import("@/app/components/settings/TokoStrukPanel").then((mod) => mod.TokoStrukPanel),
  { loading: PanelLoading }
);
const WhatsappPanel = dynamic(
  () => import("@/app/components/settings/WhatsappPanel").then((mod) => mod.WhatsappPanel),
  { loading: PanelLoading }
);
const ProfileSettingsPanel = dynamic(
  () => import("@/app/components/settings/ProfileSettingsPanel").then((mod) => mod.ProfileSettingsPanel),
  { loading: PanelLoading }
);
const SecuritySettingsPanel = dynamic(
  () => import("@/app/components/settings/SecuritySettingsPanel").then((mod) => mod.SecuritySettingsPanel),
  { loading: PanelLoading }
);
const LogoutSettingsPanel = dynamic(
  () => import("@/app/components/settings/LogoutSettingsPanel").then((mod) => mod.LogoutSettingsPanel),
  { loading: PanelLoading }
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
    <Tabs value={activeTab} onValueChange={(tab) => setActiveTab(tab as SettingsTab)} className={PROFIL.page}>
      <RevealTitle text={t("set.header")} className={PROFIL.title} />

      <TabsList value={activeTab} aria-label={t("set.aria.navigation")}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>

      <RevealGroup>
        <Card>
          <CardContent>
            {canEditStore ? (
              // Stays on the page, so what was typed is still there after a look at another tab.
              <TabsContent value="store" forceMount className="data-[state=inactive]:hidden">
                <TokoStrukPanel />
              </TabsContent>
            ) : null}
            {activeTab === "store" ? null : (
              <TabsContent value={activeTab}>
                {activeTab === "whatsapp" && <WhatsappPanel />}
                {activeTab === "profile" && <ProfileSettingsPanel />}
                {activeTab === "security" && <SecuritySettingsPanel />}
                {activeTab === "logout" && <LogoutSettingsPanel onBack={handleGoBack} onLogout={logout} />}
              </TabsContent>
            )}
          </CardContent>
        </Card>
      </RevealGroup>
    </Tabs>
  );
}

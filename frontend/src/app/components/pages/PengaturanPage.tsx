"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, type ElementType } from "react";
import {
  ChevronRight,
  Lock,
  LogOut,
  Store,
  User,
} from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS, hasRole } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";
import { BTN } from "@/app/lib/buttons";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { ICON } from "@/app/lib/spacing";
import { SettingsShellSkeleton } from "@/app/components/Skeletons";

type SettingsTab = "profile" | "store" | "security" | "logout";

const settingsPanelLoading = () => <SettingsShellSkeleton />;

const ProfileSettingsPanel = dynamic(
  () => import("@/app/components/settings/ProfileSettingsPanel").then((mod) => mod.ProfileSettingsPanel),
  { loading: settingsPanelLoading }
);
const StoreSettingsPanel = dynamic(
  () => import("@/app/components/settings/StoreSettingsPanel").then((mod) => mod.StoreSettingsPanel),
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
 * keamanan sebagai tautan ke Profil, cabang, dan keluar. Toko dan struk,
 * notifikasi, AI, dan WhatsApp menyusul setelah tabel dan API pengaturannya ada.
 */
export function PengaturanPage() {
  const { t } = useTranslation();
  const { logout, role } = useAuth();
  // Server menolak perubahan cabang dari peran lain.
  const canManageBranches = hasRole(ROLE_SETS.adminOwner, role);
  const [selectedTab, setActiveTab] = useState<SettingsTab>("profile");
  const activeTab = selectedTab === "store" && !canManageBranches ? "profile" : selectedTab;

  const handleGoBack = useCallback(() => setActiveTab("profile"), []);

  const tabs: { id: SettingsTab; label: string; icon: ElementType }[] = [
    { id: "profile", label: t("set.tab.profile"), icon: User },
    ...(canManageBranches ? [{ id: "store", label: t("set.tab.store"), icon: Store } as const] : []),
    { id: "security", label: t("set.tab.security"), icon: Lock },
    { id: "logout", label: t("set.tab.logout"), icon: LogOut },
  ];

  return (
    <div className="space-y-6 pb-6">
      <h1 className={cn(T.h1, "text-slate-900 dark:text-slate-100")}>{t("set.header")}</h1>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label={t("set.aria.navigation")}
          className="lg:col-span-1 space-y-1"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                BTN.base,
                BTN.size.md,
                "w-full flex items-center justify-between rounded-xl font-bold transition-all group",
                activeTab === tab.id
                  ? cn(BTN.variant.neutral, "translate-x-1 shadow-xl")
                  : "text-slate-400 hover:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 bg-transparent"
              )}
            >
              <div className="flex items-center gap-3">
                <tab.icon className={cn(ICON.sm, activeTab === tab.id ? "text-indigo-400" : "text-slate-300 group-hover:text-slate-500")} />
                {tab.label}
              </div>
              {activeTab === tab.id && <ChevronRight className={cn(ICON.xs, "text-white/50")} />}
            </button>
          ))}
        </div>

        <div className="lg:col-span-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm min-h-[500px] overflow-hidden flex flex-col">
            <div
              id={`panel-${activeTab}`}
              role="tabpanel"
              aria-labelledby={`tab-${activeTab}`}
              className="flex-1"
            >
              {activeTab === "profile" && <ProfileSettingsPanel t={t} />}
              {activeTab === "store" && <StoreSettingsPanel t={t} />}
              {activeTab === "security" && <SecuritySettingsPanel t={t} />}
              {activeTab === "logout" && <LogoutSettingsPanel t={t} onBack={handleGoBack} onLogout={logout} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

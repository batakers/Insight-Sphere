"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { SIDEBAR } from "@/app/lib/nav";
import { LAYOUT_CLASS } from "@/app/lib/layout";
import { cn } from "@/app/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { BranchLabel } from "./BranchLabel";
import { ConnectionStatus } from "./ConnectionStatus";
import { RitmaLogo } from "./RitmaLogo";
import { SidebarNav } from "./SidebarNav";

const SIDEBAR_KEY = "sidebar_collapsed";

/**
 * Sidebar Ritma untuk layar >= 1024 px (papan "Sidebar", SPEC 4.11):
 * logo, label cabang, menu per kelompok sesuai peran, status koneksi, dan
 * profil dengan menu akun "…". Di bawah 1024 px menu ini pindah ke
 * MobileMenu. Bisa diciutkan lewat menu akun (pilihan disimpan di browser).
 */
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(SIDEBAR_KEY) === "true";
  });

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  }, [collapsed]);

  const { t } = useTranslation();
  const { user, role, actualRole } = useAuth();

  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const profileLabel = name ? `${t("menu.profile")}: ${name}` : t("menu.profile");
  const roleLabel = t(`um.role.${actualRole ?? role}`);

  return (
    <aside
      className={cn(
        SIDEBAR.aside,
        collapsed ? LAYOUT_CLASS.sidebarCollapsed : LAYOUT_CLASS.sidebarExpanded,
        collapsed ? SIDEBAR.padCollapsed : SIDEBAR.padExpanded,
      )}
    >
      <Link
        href="/"
        aria-label={t("shell.home_link")}
        className={cn(SIDEBAR.logoLink, collapsed && "self-center px-0")}
      >
        {collapsed ? (
          <RitmaLogo variant="symbol" className={SIDEBAR.logoSymbol} />
        ) : (
          <RitmaLogo className={SIDEBAR.logo} />
        )}
      </Link>

      <BranchLabel collapsed={collapsed} />

      <SidebarNav collapsed={collapsed} />

      <div className={SIDEBAR.footer}>
        <ConnectionStatus variant={collapsed ? "dot" : "card"} />

        {collapsed ? (
          <div className={SIDEBAR.profileCollapsed}>
            <Link href={NAV_PROFILE.path} aria-label={profileLabel} title={profileLabel} className={SIDEBAR.avatarLink}>
              <span className={SIDEBAR.avatar} aria-hidden="true">
                {initial}
              </span>
            </Link>
            <AccountMenu
              collapsed
              side="right"
              align="end"
              onToggleCollapsed={() => setCollapsed(false)}
            />
          </div>
        ) : (
          <div className={SIDEBAR.profile}>
            <span className={SIDEBAR.avatar} aria-hidden="true">
              {initial}
            </span>
            <Link href={NAV_PROFILE.path} className={SIDEBAR.profileLink}>
              <span className={SIDEBAR.profileName}>{name}</span>
              <span className={SIDEBAR.profileMeta}>
                {t("shell.account.view_profile", { role: roleLabel })}
              </span>
            </Link>
            <AccountMenu onToggleCollapsed={() => setCollapsed(true)} />
          </div>
        )}
      </div>
    </aside>
  );
}

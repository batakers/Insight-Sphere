"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { useStockAlertCount } from "@/app/hooks/useStockAlertCount";
import { buildNavMenu, NAV_PROFILE, type NavMenuItem } from "@/app/lib/nav-menu";
import { matchesRoutePrefix } from "@/app/lib/route-policy";
import { SIDEBAR } from "@/app/lib/nav";
import { LAYOUT_CLASS } from "@/app/lib/layout";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { BranchLabel } from "./BranchLabel";
import { ConnectionStatus } from "./ConnectionStatus";
import { NAV_ICONS } from "./navIcons";
import { RitmaLogo } from "./RitmaLogo";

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

  const pathname = usePathname() || "/";
  const { t } = useTranslation();
  const { user, role, actualRole } = useAuth();
  const stockAlerts = useStockAlertCount();

  const groups = buildNavMenu(routes, role);
  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const profileLabel = name ? `${t("menu.profile")}: ${name}` : t("menu.profile");
  const roleLabel = t(`um.role.${actualRole ?? role}`);

  const badgeFor = (item: NavMenuItem) =>
    item.badge === "stockAlerts" && stockAlerts !== null && stockAlerts > 0 ? stockAlerts : null;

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

      <nav aria-label={t("shell.nav_label")} className={SIDEBAR.nav}>
        {groups.map((group) => (
          <div key={group.id} className="flex flex-col gap-0.5">
            {group.showLabel &&
              (collapsed ? (
                <div role="separator" className={SIDEBAR.groupDivider} />
              ) : (
                <p className={SIDEBAR.groupLabel}>{t(group.labelKey)}</p>
              ))}
            {group.items.map((item) => {
              const Icon = NAV_ICONS[item.id];
              const active = matchesRoutePrefix(pathname, item.path);
              const label = t(item.labelKey);
              const count = badgeFor(item);
              return (
                <Link
                  key={item.id}
                  href={item.path}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? label : undefined}
                  className={cn(
                    SIDEBAR.item,
                    collapsed && SIDEBAR.itemCollapsed,
                    active ? SIDEBAR.itemActive : SIDEBAR.itemInactive,
                  )}
                >
                  <span className={cn(SIDEBAR.tile, active ? SIDEBAR.tileActive : SIDEBAR.tileInactive)}>
                    {Icon && <Icon className={SIZE.iconMd} aria-hidden="true" />}
                  </span>
                  <span className={collapsed ? "sr-only" : "min-w-0 flex-1 truncate"}>{label}</span>
                  {count !== null && (
                    <>
                      <span
                        aria-hidden="true"
                        className={cn(collapsed ? SIDEBAR.badgeCollapsed : SIDEBAR.badge, SIDEBAR.badgeWarning)}
                      >
                        {count}
                      </span>
                      <span className="sr-only">{`, ${t("shell.badge.stock_alerts", { count })}`}</span>
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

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

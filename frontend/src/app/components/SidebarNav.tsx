"use client";

import { usePathname } from "next/navigation";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { useStockAlertCount } from "@/app/hooks/useStockAlertCount";
import { buildNavMenu } from "@/app/lib/nav-menu";
import { matchesRoutePrefix } from "@/app/lib/route-policy";
import { SIDEBAR } from "@/app/lib/nav";
import { cn } from "@/app/lib/utils";
import { ActivePill } from "./motion/ActivePill";
import { NavLink } from "./NavLink";

interface SidebarNavProps {
  /** Icons only (collapsed desktop sidebar). */
  collapsed?: boolean;
  /** Called when a page is opened (the drawer closes itself). */
  onNavigate?: () => void;
}

/**
 * Menu halaman per kelompok sesuai peran. Dipakai sidebar desktop dan menu
 * geser di tablet, jadi isi dan urutannya selalu sama.
 */
export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const pathname = usePathname() || "/";
  const { t } = useTranslation();
  const { role } = useAuth();
  const stockAlerts = useStockAlertCount();

  const menu = buildNavMenu(routes, role);
  const activeId = menu.flatMap((group) => group.items).find((item) => matchesRoutePrefix(pathname, item.path))?.id ?? null;

  return (
    <nav aria-label={t("shell.nav_label")} className={cn(SIDEBAR.nav, collapsed && SIDEBAR.navCollapsed)}>
      <div className="relative flex flex-col gap-0.5 pointer-fine:gap-0">
        <ActivePill
          selector="[aria-current=page]"
          activeKey={activeId}
          className={SIDEBAR.itemPill}
        />
        {menu.map((group) => (
          <div key={group.id} className="flex flex-col gap-0.5 pointer-fine:gap-0">
            {group.showLabel &&
              (collapsed ? (
                <div role="separator" className={SIDEBAR.groupDivider} />
              ) : (
                <p className={SIDEBAR.groupLabel}>{t(group.labelKey)}</p>
              ))}
            {group.items.map((item) => (
              <NavLink
                key={item.id}
                item={item}
                active={item.id === activeId}
                stockAlerts={stockAlerts}
                collapsed={collapsed}
                onClick={onNavigate}
              />
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}

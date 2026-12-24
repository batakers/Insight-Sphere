"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tip } from "@/app/components/ui/tooltip";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { useStockAlertCount } from "@/app/hooks/useStockAlertCount";
import { buildNavMenu, type NavMenuItem } from "@/app/lib/nav-menu";
import { matchesRoutePrefix } from "@/app/lib/route-policy";
import { SIDEBAR } from "@/app/lib/nav";
import { cn } from "@/app/lib/utils";
import { ActivePill } from "./motion/ActivePill";
import { NAV_ICONS } from "./navIcons";

interface SidebarNavProps {
  /** Icons only (collapsed desktop sidebar). */
  collapsed?: boolean;
  /** Called when a page is opened (the phone drawer closes itself). */
  onNavigate?: () => void;
}

/**
 * Menu halaman per kelompok sesuai peran. Dipakai sidebar desktop dan sidebar
 * geser di HP, jadi isi dan urutannya selalu sama.
 */
export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const pathname = usePathname() || "/";
  const { t } = useTranslation();
  const { role } = useAuth();
  const stockAlerts = useStockAlertCount();

  const badgeFor = (item: NavMenuItem) =>
    item.badge === "stockAlerts" && stockAlerts !== null && stockAlerts > 0 ? stockAlerts : null;

  const menu = buildNavMenu(routes, role);
  const activeId = menu.flatMap((group) => group.items).find((item) => matchesRoutePrefix(pathname, item.path))?.id ?? null;

  return (
    <nav aria-label={t("shell.nav_label")} className={SIDEBAR.nav}>
      <div className="relative flex flex-col gap-0.5">
        <ActivePill
          selector="[aria-current=page]"
          activeKey={`${activeId}-${collapsed}`}
          className={SIDEBAR.itemPill}
        />
        {menu.map((group) => (
          <div key={group.id} className="flex flex-col gap-0.5">
            {group.showLabel &&
              (collapsed ? (
                <div role="separator" className={SIDEBAR.groupDivider} />
              ) : (
                <p className={SIDEBAR.groupLabel}>{t(group.labelKey)}</p>
              ))}
            {group.items.map((item) => {
              const Icon = NAV_ICONS[item.id];
              const active = item.id === activeId;
              const label = t(item.labelKey);
              const count = badgeFor(item);
              return (
                <Tip key={item.id} side="right" text={collapsed ? label : undefined}>
                  <Link
                    href={item.path}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      SIDEBAR.item,
                      collapsed && SIDEBAR.itemCollapsed,
                      active ? SIDEBAR.itemActive : SIDEBAR.itemInactive,
                    )}
                  >
                    <span className={cn(SIDEBAR.tile, active ? SIDEBAR.tileActive : SIDEBAR.tileInactive)}>
                      {Icon && <Icon className="size-4.5" aria-hidden="true" />}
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
                </Tip>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

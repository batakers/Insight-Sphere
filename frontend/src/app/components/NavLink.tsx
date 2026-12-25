"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import type { NavMenuItem } from "@/app/lib/nav-menu";
import { SIDEBAR } from "@/app/lib/nav";
import { cn } from "@/app/lib/utils";
import { NAV_ICONS } from "./navIcons";

interface NavLinkProps extends Omit<ComponentProps<typeof Link>, "href"> {
  item: NavMenuItem;
  active: boolean;
  /** Critical and sold out products, or null. Shown on the item that carries the badge. */
  stockAlerts: number | null;
  /** Icon only (collapsed desktop sidebar). */
  collapsed?: boolean;
}

/** Satu halaman di menu: sidebar, menu geser tablet, dan kartu bar bawah HP. */
export function NavLink({ item, active, stockAlerts, collapsed = false, className, ...props }: NavLinkProps) {
  const { t } = useTranslation();
  const Icon = NAV_ICONS[item.id];
  const label = t(item.labelKey);
  const count = item.badge === "stockAlerts" && stockAlerts !== null && stockAlerts > 0 ? stockAlerts : null;

  return (
    <Tip side="right" text={collapsed ? label : undefined}>
      <Link
        href={item.path}
        aria-current={active ? "page" : undefined}
        className={cn(SIDEBAR.item, active ? SIDEBAR.itemActive : SIDEBAR.itemInactive, className)}
        {...props}
      >
        <span className={cn(SIDEBAR.tile, active ? SIDEBAR.tileActive : SIDEBAR.tileInactive)}>
          {Icon && <Icon className="size-4.5" aria-hidden="true" />}
        </span>
        <span className={cn(SIDEBAR.label, collapsed && "opacity-0")}>{label}</span>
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
}

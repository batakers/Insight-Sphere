"use client";

import { useEffect, useId, useRef, useState, type FocusEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { useStockAlertCount } from "@/app/hooks/useStockAlertCount";
import { useThemeSwitch } from "@/app/hooks/useThemeSwitch";
import { Z } from "@/app/lib/elevation";
import {
  NAV_PROFILE,
  buildNavMenu,
  buildBarTabs,
  barTabOf,
  syncMenuSheet,
  type MenuSheetState,
} from "@/app/lib/nav-menu";
import { GROUP_BAR, SIDEBAR } from "@/app/lib/nav";
import { matchesRoutePrefix } from "@/app/lib/route-policy";
import { cn } from "@/app/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { ConnectionStatus } from "./ConnectionStatus";
import { HelpButton } from "./HelpButton";
import { ActivePill } from "./motion/ActivePill";
import { NAV_ICONS } from "./navIcons";
import { NavLink } from "./NavLink";

/**
 * Menu di bawah 1024 px (DESIGN 12): kelompok yang sama dengan sidebar, di
 * bawah layar di HP dan di sisi kiri di tablet. Tiap tombol langsung membuka
 * halaman utama kelompoknya; halaman lainnya ada di deretan tab di atas
 * (GroupPages). Hanya "Lainnya" yang membuka kartu: akun, Pengaturan, mode
 * gelap, dan bantuan.
 */
export function GroupBar() {
  const { t } = useTranslation();
  const { user, role, actualRole } = useAuth();
  const { isDark, toggle } = useThemeSwitch();
  const stockAlerts = useStockAlertCount();
  const moreRef = useRef<HTMLButtonElement>(null);
  const cardId = useId();
  const pathname = usePathname() || "/";
  const [menu, setMenu] = useState<MenuSheetState>(() => ({ open: false, pathname }));

  // A new page closes the card.
  const current = syncMenuSheet(menu, pathname);
  if (current !== menu) setMenu(current);
  const { open } = current;
  const close = () => setMenu({ open: false, pathname });

  // On the document: Safari does not focus a clicked button, so the key may not start in the card.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // A menu inside, such as the account menu, handles its own Esc first.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setMenu({ open: false, pathname });
      moreRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, pathname]);

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    // The account menu and the help popover are drawn elsewhere, but belong to this card.
    if (!open || !next || event.currentTarget.contains(next) || next.closest("[role=menu], [role=dialog]")) return;
    close();
  };

  const tabs = buildBarTabs(buildNavMenu(routes, role));
  const pages = [...tabs.flatMap((tab) => tab.items), NAV_PROFILE];
  const activeId = pages.find((page) => matchesRoutePrefix(pathname, page.path))?.id ?? null;

  const shown = open ? "more" : barTabOf(tabs, activeId);
  const more = tabs[tabs.length - 1].items;

  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const roleLabel = t(`um.role.${actualRole ?? role}`);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={close}
        className={cn(Z.overlay, GROUP_BAR.scrim, !open && "pointer-events-none opacity-0")}
      />
      <nav aria-label={t("shell.nav_label")} onBlur={onBlur} className={cn(Z.modal, GROUP_BAR.root)}>
        <div className={GROUP_BAR.bar}>
          <ActivePill selector="[data-shown=true]" activeKey={shown} className={GROUP_BAR.pill} />
          {tabs.map((tab) => {
            const opensCard = tab.id === "more";
            const Icon = opensCard ? Menu : NAV_ICONS[tab.items[0].id];
            const alerts = stockAlerts && tab.items.some((item) => item.badge === "stockAlerts") ? stockAlerts : null;
            const content = (
              <>
                <Icon className="size-5" aria-hidden="true" />
                <span className="max-w-full truncate">{t(tab.labelKey)}</span>
                {alerts !== null && (
                  <>
                    <span aria-hidden="true" className={cn(SIDEBAR.badgeCollapsed, SIDEBAR.badgeWarning, GROUP_BAR.badge)}>
                      {alerts}
                    </span>
                    <span className="sr-only">{`, ${t("shell.badge.stock_alerts", { count: alerts })}`}</span>
                  </>
                )}
              </>
            );
            const className = cn(GROUP_BAR.tab, shown === tab.id ? GROUP_BAR.tabShown : null);

            return opensCard ? (
              <Button
                key={tab.id}
                ref={moreRef}
                variant="ghost"
                data-shown={shown === tab.id}
                aria-expanded={open}
                aria-controls={cardId}
                onClick={() => setMenu({ open: !open, pathname })}
                className={cn(className, GROUP_BAR.more)}
              >
                {content}
              </Button>
            ) : (
              <Button key={tab.id} asChild variant="ghost" className={className}>
                <Link
                  href={tab.items[0].path}
                  onClick={close}
                  data-shown={shown === tab.id}
                  // "true": another page of this group is open.
                  aria-current={activeId === tab.items[0].id ? "page" : shown === tab.id ? "true" : undefined}
                >
                  {content}
                </Link>
              </Button>
            );
          })}
        </div>

        <div id={cardId} inert={!open} className={cn(GROUP_BAR.card, !open && GROUP_BAR.cardClosed)}>
          <div className={GROUP_BAR.account}>
            <span className={SIDEBAR.avatar} aria-hidden="true">
              {initial}
            </span>
            <Link href={NAV_PROFILE.path} onClick={close} className={SIDEBAR.profileLink}>
              <span className={SIDEBAR.profileName}>{name}</span>
              <span className={SIDEBAR.profileMeta}>{t("shell.account.view_profile", { role: roleLabel })}</span>
            </Link>
            <AccountMenu onNavigate={close} />
          </div>

          <div className="relative flex flex-col">
            <ActivePill
              selector="[aria-current=page]"
              activeKey={activeId}
              className={SIDEBAR.itemPill}
            />
            {more.map((item) => (
              <NavLink
                key={item.id}
                item={item}
                active={item.id === activeId}
                stockAlerts={stockAlerts}
                onClick={close}
                className={GROUP_BAR.page}
              />
            ))}
          </div>

          <div className={GROUP_BAR.tools}>
            <div className="min-w-0 flex-1">
              <ConnectionStatus />
            </div>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("common.toggle_dark_mode")}
              aria-pressed={isDark}
              onClick={(event) => toggle(event.currentTarget)}
            >
              {isDark ? <Sun className="size-4.5" aria-hidden="true" /> : <Moon className="size-4.5" aria-hidden="true" />}
            </Button>
            <HelpButton />
          </div>
        </div>
      </nav>
    </>
  );
}

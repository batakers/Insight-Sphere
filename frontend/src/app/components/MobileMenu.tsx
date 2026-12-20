"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Dialog } from "radix-ui";
import { LayoutGrid, LogOut, Monitor, Moon, Search, Sun, X } from "lucide-react";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { useStockAlertCount } from "@/app/hooks/useStockAlertCount";
import {
  buildMenuSections,
  buildNavMenu,
  filterMenuSections,
  NAV_PROFILE,
  syncMenuSheet,
  type MenuSheetState,
} from "@/app/lib/nav-menu";
import { matchesRoutePrefix } from "@/app/lib/route-policy";
import { MEDIA } from "@/app/lib/responsive";
import { MENU_SHEET, SIDEBAR, TOPBAR } from "@/app/lib/nav";
import { Z } from "@/app/lib/elevation";
import { SAFE_AREA } from "@/app/lib/layout";
import { SIZE } from "@/app/lib/spacing";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { BranchLabel } from "./BranchLabel";
import { ConnectionStatus } from "./ConnectionStatus";
import { HelpButton } from "./HelpButton";
import { NAV_ICONS } from "./navIcons";
import { RitmaLogo } from "./RitmaLogo";

interface MobileMenuProps {
  /** Whether the role may open /kasir (same rule as routes.tsx). */
  canOpenKasir: boolean;
}

/**
 * Menu semua halaman untuk layar < 1024 px (papan "Menu semua halaman (HP)").
 * Tombol arang di bar atas membuka dialog layar penuh berisi pencarian
 * halaman, label cabang, kisi halaman per kelompok, status koneksi, dan
 * profil dengan mode gelap, bantuan, menu akun, dan keluar.
 *
 * Radix Dialog menangani perilaku dialog: fokus terkunci di dalam menu, Esc
 * menutup, fokus kembali ke tombol menu, halaman di belakang disembunyikan
 * dari pembaca layar, dan halaman di belakang tidak ikut menggulir (Overlay).
 * Menu tertutup sendiri setiap halaman berganti, termasuk lewat menu akun.
 */
export function MobileMenu({ canOpenKasir }: MobileMenuProps) {
  const pathname = usePathname() || "/";
  const [sheet, setSheet] = useState<MenuSheetState>(() => ({ open: false, query: "", pathname }));
  const closeRef = useRef<HTMLButtonElement>(null);

  // A new page closes the sheet and clears its search. The state is adjusted
  // while rendering (React's "store information from previous renders"), so
  // the sheet never shows on the new page.
  const current = syncMenuSheet(sheet, pathname);
  if (current !== sheet) setSheet(current);
  const { open, query } = current;
  const { t } = useTranslation();
  const { user, role, actualRole, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const stockAlerts = useStockAlertCount();

  // At 1024 px and up the sidebar takes over; close the sheet when the
  // window grows past that width.
  useEffect(() => {
    const desktop = window.matchMedia(MEDIA.lg);
    const onChange = () => {
      if (desktop.matches) setSheet((state) => ({ ...state, open: false, query: "" }));
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  const sections = filterMenuSections(buildMenuSections(buildNavMenu(routes, role)), query, t);
  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const roleLabel = t(`um.role.${actualRole ?? role}`);
  const isDark = resolvedTheme === "dark";

  const handleOpenChange = (next: boolean) => {
    setSheet({ open: next, query: next ? query : "", pathname });
  };
  const close = () => handleOpenChange(false);

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={t("shell.menu.open")}
          aria-expanded={open}
          className={TOPBAR.menuButton}
        >
          <LayoutGrid className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, MENU_SHEET.overlay)} />
        <Dialog.Content
          aria-modal="true"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // Start on the close button, at the same spot as the menu button.
            event.preventDefault();
            closeRef.current?.focus();
          }}
          className={cn(Z.modal, MENU_SHEET.content, "pt-[env(safe-area-inset-top)]")}
        >
          <Dialog.Title className="sr-only">{t("shell.menu.title")}</Dialog.Title>

          <div className={TOPBAR.row}>
            <Link
              href="/"
              onClick={close}
              aria-label={t("shell.home_link")}
              className={cn(TOPBAR.logoLink, "md:mr-auto")}
            >
              <RitmaLogo className={TOPBAR.logo} />
            </Link>
            {canOpenKasir && (
              <Link href="/kasir" onClick={close} className={TOPBAR.kasirPill}>
                <Monitor className={SIZE.iconSm} aria-hidden="true" />
                {t("shell.open_kasir")}
              </Link>
            )}
            <Dialog.Close asChild>
              <button ref={closeRef} type="button" aria-label={t("shell.menu.close")} className={TOPBAR.menuButton}>
                <X className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className={cn(MENU_SHEET.column, "flex flex-col gap-2.5 pt-1.5", SAFE_AREA.x, SAFE_AREA.xMd)}>
              <label className={MENU_SHEET.search}>
                <Search className={SIZE.iconMd} aria-hidden="true" />
                <span className="sr-only">{t("shell.menu.search")}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setSheet({ open, query: event.target.value, pathname })}
                  placeholder={t("shell.menu.search")}
                  enterKeyHint="search"
                  autoComplete="off"
                  className={cn(T.input, MENU_SHEET.searchInput)}
                />
              </label>
              <BranchLabel />
            </div>

            <nav
              aria-label={t("shell.menu.nav_label")}
              className={cn(MENU_SHEET.column, "pb-3", SAFE_AREA.x3, SAFE_AREA.x5Md)}
            >
              {sections.length === 0 ? (
                <p role="status" className={MENU_SHEET.empty}>
                  {t("shell.menu.search_empty")}
                </p>
              ) : (
                sections.map((section) => (
                  <section key={section.id} aria-labelledby={`menu-section-${section.id}`}>
                    <h2 id={`menu-section-${section.id}`} className={MENU_SHEET.sectionLabel}>
                      {t(section.labelKey)}
                    </h2>
                    <ul className={MENU_SHEET.grid}>
                      {section.items.map((item) => {
                        const Icon = NAV_ICONS[item.id];
                        // Profil redirects to Pengaturan for now, so it is never the current page.
                        const active = item.id !== NAV_PROFILE.id && matchesRoutePrefix(pathname, item.path);
                        const count =
                          item.badge === "stockAlerts" && stockAlerts !== null && stockAlerts > 0 ? stockAlerts : null;
                        return (
                          <li key={item.id}>
                            <Link
                              href={item.path}
                              onClick={close}
                              aria-current={active ? "page" : undefined}
                              className={cn(MENU_SHEET.tile, active ? MENU_SHEET.tileActive : MENU_SHEET.tileInactive)}
                            >
                              <span
                                className={cn(
                                  MENU_SHEET.tileIcon,
                                  active ? MENU_SHEET.tileIconActive : MENU_SHEET.tileIconInactive,
                                )}
                              >
                                {Icon && <Icon className="size-5.5" aria-hidden="true" />}
                              </span>
                              {t(item.labelKey)}
                              {count !== null && (
                                <>
                                  <span aria-hidden="true" className={cn(MENU_SHEET.tileBadge, SIDEBAR.badgeWarning)}>
                                    {count}
                                  </span>
                                  <span className="sr-only">{`, ${t("shell.badge.stock_alerts", { count })}`}</span>
                                </>
                              )}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))
              )}
            </nav>
          </div>

          <div
            className={cn(
              MENU_SHEET.footer,
              "pb-[calc(1.5rem_+_env(safe-area-inset-bottom,0px))]",
              SAFE_AREA.x,
              SAFE_AREA.xMd,
            )}
          >
            <div className={cn(MENU_SHEET.column, "flex flex-col gap-2.5")}>
              <ConnectionStatus variant="line" />
              <div className="flex items-center gap-2">
                <span className={MENU_SHEET.avatar} aria-hidden="true">
                  {initial}
                </span>
                <Link href={NAV_PROFILE.path} onClick={close} className={SIDEBAR.profileLink}>
                  <span className={SIDEBAR.profileName}>{name}</span>
                  <span className={SIDEBAR.profileMeta}>{t("shell.account.view_profile", { role: roleLabel })}</span>
                </Link>
                <button
                  type="button"
                  aria-label={t("common.toggle_dark_mode")}
                  aria-pressed={isDark}
                  onClick={() => setTheme(isDark ? "light" : "dark")}
                  className={TOPBAR.iconButton}
                >
                  {isDark ? (
                    <Sun className={SIZE.iconMd} aria-hidden="true" />
                  ) : (
                    <Moon className={SIZE.iconMd} aria-hidden="true" />
                  )}
                </button>
                <HelpButton />
                <AccountMenu triggerClassName={TOPBAR.iconButton} onNavigate={close} />
                <button
                  type="button"
                  aria-label={t("shell.account.logout")}
                  title={t("shell.account.logout")}
                  onClick={() => {
                    close();
                    void logout();
                  }}
                  className={TOPBAR.iconButton}
                >
                  <LogOut className={SIZE.iconMd} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

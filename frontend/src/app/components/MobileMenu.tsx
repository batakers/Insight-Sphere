"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/app/components/ui/sheet";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { NAV_PROFILE, syncMenuSheet, type MenuSheetState } from "@/app/lib/nav-menu";
import { MEDIA } from "@/app/lib/responsive";
import { SIDEBAR, TOPBAR } from "@/app/lib/nav";
import { useThemeSwitch } from "@/app/hooks/useThemeSwitch";
import { AccountMenu } from "./AccountMenu";
import { BranchLabel } from "./BranchLabel";
import { ConnectionStatus } from "./ConnectionStatus";
import { HelpButton } from "./HelpButton";
import { RitmaLogo } from "./RitmaLogo";
import { SidebarNav } from "./SidebarNav";

/**
 * Sidebar geser untuk layar < 1024 px. Tombol di kiri bar atas membukanya dari
 * kiri, dengan isi yang sama seperti sidebar desktop: cabang, menu per
 * kelompok, status koneksi, dan profil. Mode gelap dan bantuan ada di baris
 * atasnya, karena di HP dan tablet keduanya tidak ada di bar atas.
 *
 * Radix Dialog menangani perilaku dialog: fokus terkunci di dalam menu, Esc
 * dan ketukan di luar menutup, fokus kembali ke tombol menu, halaman di
 * belakang disembunyikan dari pembaca layar dan tidak ikut menggulir (Overlay).
 * Menu tertutup sendiri setiap halaman berganti, termasuk lewat menu akun.
 */
export function MobileMenu() {
  const pathname = usePathname() || "/";
  const [sheet, setSheet] = useState<MenuSheetState>(() => ({ open: false, pathname }));
  const closeRef = useRef<HTMLButtonElement>(null);

  // A new page closes the drawer. The state is adjusted while rendering
  // (React's "store information from previous renders"), so the drawer never
  // shows on the new page.
  const current = syncMenuSheet(sheet, pathname);
  if (current !== sheet) setSheet(current);
  const { open } = current;
  const { t } = useTranslation();
  const { user, role, actualRole } = useAuth();
  const { isDark, toggle } = useThemeSwitch();

  // At 1024 px and up the sidebar takes over; close the drawer when the
  // window grows past that width.
  useEffect(() => {
    const desktop = window.matchMedia(MEDIA.lg);
    const onChange = () => {
      if (desktop.matches) setSheet((state) => ({ ...state, open: false }));
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const roleLabel = t(`um.role.${actualRole ?? role}`);

  const handleOpenChange = (next: boolean) => setSheet({ open: next, pathname });
  const close = () => handleOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label={t("shell.menu.open")} aria-expanded={open} className="lg:hidden">
          <Menu className="size-4.5" aria-hidden="true" />
        </Button>
      </SheetTrigger>

      <SheetContent
        side="menu"
        aria-modal="true"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          closeRef.current?.focus();
        }}
        className="gap-3.5"
      >
        <SheetTitle className="sr-only">{t("shell.nav_label")}</SheetTitle>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/"
            onClick={close}
            aria-label={t("shell.home_link")}
            className="mr-auto flex min-h-11 shrink-0 items-center rounded-full"
          >
            <RitmaLogo className={TOPBAR.logo} />
          </Link>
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
          <SheetClose asChild>
            <Button ref={closeRef} variant="outline" size="icon" aria-label={t("shell.menu.close")}>
              <X className="size-4.5" aria-hidden="true" />
            </Button>
          </SheetClose>
        </div>

        <BranchLabel />

        <SidebarNav onNavigate={close} />

        <div className={SIDEBAR.footer}>
          <ConnectionStatus variant="card" />
          <div className={SIDEBAR.profile}>
            <span className={SIDEBAR.avatar} aria-hidden="true">
              {initial}
            </span>
            <Link href={NAV_PROFILE.path} onClick={close} className={SIDEBAR.profileLink}>
              <span className={SIDEBAR.profileName}>{name}</span>
              <span className={SIDEBAR.profileMeta}>{t("shell.account.view_profile", { role: roleLabel })}</span>
            </Link>
            <AccountMenu onNavigate={close} />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

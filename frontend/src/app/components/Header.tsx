"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { Toaster } from "sonner";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_CODES, hasRole } from "@/app/domain/constants";
import { TOPBAR } from "@/app/lib/nav";
import { Z } from "@/app/lib/elevation";
import { cn } from "@/app/lib/utils";
import { CommandPalette } from "./CommandPalette";
import { HelpButton } from "./HelpButton";
import { MobileMenu } from "./MobileMenu";
import { NotificationCenter } from "./NotificationCenter";
import { RitmaLogo } from "./RitmaLogo";

/**
 * Bar atas Ritma (papan "Bar atas", "Beranda HP", "Beranda tablet").
 *
 * - >= 1024 px: pencarian Ctrl K, mode gelap, bantuan, notifikasi, dan
 *   tombol lime "Buka kasir". Logo ada di sidebar.
 * - 768–1023 px: logo, pencarian, "Buka kasir", notifikasi, tombol menu.
 * - < 768 px: logo, "Kasir", notifikasi, tombol menu.
 *
 * Di bawah 1024 px mode gelap dan bantuan ada di menu layar penuh
 * (MobileMenu). Satu komponen untuk semua lebar, jadi CommandPalette dan
 * NotificationCenter hanya dipasang sekali (satu pintasan Ctrl K, satu
 * polling notifikasi).
 */
export function Header() {
  const { t } = useTranslation();
  const { role, actualRole } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  // "Buka kasir" follows the kasir route rules in routes.tsx.
  const kasirRoute = routes.find((route) => route.id === "kasir");
  const canOpenKasir = !kasirRoute?.allowedRoles || hasRole(kasirRoute.allowedRoles, role);

  return (
    <>
      <header
        data-mirroring={actualRole === ROLE_CODES.admin && role !== ROLE_CODES.admin ? role : undefined}
        className={cn(TOPBAR.bar, Z.header, "pt-[env(safe-area-inset-top)]")}
      >
        <div className={TOPBAR.row}>
          <Link href="/" aria-label={t("shell.home_link")} className={TOPBAR.logoLink}>
            <RitmaLogo className={TOPBAR.logo} />
          </Link>

          {/* Ctrl K. The trigger looks like a search field from 768 px up. */}
          <CommandPalette triggerClassName={TOPBAR.search} />

          <div className={TOPBAR.tools}>
            <button
              type="button"
              aria-label={t("common.toggle_dark_mode")}
              aria-pressed={isDark}
              title={t("common.toggle_dark_mode")}
              onClick={() => setTheme(isDark ? "light" : "dark")}
              className={cn(TOPBAR.iconButton, "hidden lg:flex")}
            >
              {isDark ? <Sun className="size-4.5" aria-hidden="true" /> : <Moon className="size-4.5" aria-hidden="true" />}
            </button>
            <HelpButton className="hidden lg:flex" />

            {/* Phones and tablets: Kasir sits before the bell (HP and tablet boards). */}
            {canOpenKasir && (
              <Link href="/kasir" className={cn(TOPBAR.kasirPill, "lg:hidden")}>
                <Monitor className="size-4" aria-hidden="true" />
                <span className="md:hidden">{t("shell.kasir_short")}</span>
                <span className="hidden md:inline">{t("shell.open_kasir")}</span>
              </Link>
            )}

            <NotificationCenter />

            {/* Desktop: "Buka kasir" is the last item (Topbar board). */}
            {canOpenKasir && (
              <Link href="/kasir" className={cn(TOPBAR.kasirPill, "hidden lg:flex")}>
                <Monitor className="size-4.5" aria-hidden="true" />
                {t("shell.open_kasir")}
              </Link>
            )}

            <MobileMenu canOpenKasir={canOpenKasir} />
          </div>
        </div>
      </header>

      <Toaster position="top-right" richColors />
    </>
  );
}

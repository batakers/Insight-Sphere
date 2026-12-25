"use client";

import Link from "next/link";
import { Monitor, Moon, Sun } from "lucide-react";
import { RevealGroup, RevealItem } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Tip } from "@/app/components/ui/tooltip";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_CODES, hasRole } from "@/app/domain/constants";
import { TOPBAR } from "@/app/lib/nav";
import { Z } from "@/app/lib/elevation";
import { useThemeSwitch } from "@/app/hooks/useThemeSwitch";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { BranchLabel } from "./BranchLabel";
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
 * - 768–1023 px: tombol menu, logo, pencarian, "Buka kasir", notifikasi.
 * - < 768 px: simbol, cabang, "Kasir", notifikasi. Menunya ada di bar bawah
 *   (PhoneBar).
 *
 * Di bawah 1024 px mode gelap dan bantuan ada di menu geser (MobileMenu) atau
 * di "Lainnya" (PhoneBar). Satu komponen untuk semua lebar, jadi CommandPalette dan
 * NotificationCenter hanya dipasang sekali (satu pintasan Ctrl K, satu
 * polling notifikasi).
 */
export function Header() {
  const { t } = useTranslation();
  const { role, actualRole } = useAuth();
  const { isDark, toggle } = useThemeSwitch();
  const tablet = useBreakpoint("md");

  // "Buka kasir" follows the kasir route rules in routes.tsx.
  const kasirRoute = routes.find((route) => route.id === "kasir");
  const canOpenKasir = !kasirRoute?.allowedRoles || hasRole(kasirRoute.allowedRoles, role);

  return (
    <header
      data-mirroring={actualRole === ROLE_CODES.admin && role !== ROLE_CODES.admin ? role : undefined}
      className={cn(TOPBAR.bar, Z.header, "pt-[env(safe-area-inset-top)]")}
    >
      <RevealGroup once="header">
        <RevealItem className={TOPBAR.row}>
          {tablet ? <MobileMenu /> : null}

          <Link href="/" aria-label={t("shell.home_link")} className={TOPBAR.logoLink}>
            <RitmaLogo variant={tablet ? "word" : "symbol"} tight className={TOPBAR.logo} />
          </Link>
          {tablet ? null : <BranchLabel plain className={TOPBAR.branch} />}

          {/* Ctrl K. The trigger looks like a search field from 768 px up. */}
          <CommandPalette triggerClassName={TOPBAR.search} />

          <div className={TOPBAR.tools}>
            <Tip text={t("common.toggle_dark_mode")}>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("common.toggle_dark_mode")}
                aria-pressed={isDark}
                onClick={(event) => toggle(event.currentTarget)}
                className="hidden lg:inline-flex"
              >
                {isDark ? <Sun className="size-4.5" aria-hidden="true" /> : <Moon className="size-4.5" aria-hidden="true" />}
              </Button>
            </Tip>
            <HelpButton className="hidden lg:inline-flex" />

            {/* Phones and tablets: Kasir sits before the bell (HP and tablet boards). */}
            {canOpenKasir && (
              <Button asChild variant="lime" className="px-3.5 text-body lg:hidden">
                <Link href="/kasir">
                  <Monitor aria-hidden="true" />
                  <span className="md:hidden">{t("shell.kasir_short")}</span>
                  <span className="hidden md:inline">{t("shell.open_kasir")}</span>
                </Link>
              </Button>
            )}

            <NotificationCenter />

            {/* Desktop: "Buka kasir" is the last item (Topbar board). */}
            {canOpenKasir && (
              <Button asChild variant="lime" className="hidden pr-4.5 text-body lg:inline-flex">
                <Link href="/kasir">
                  <Monitor className="size-4.5" aria-hidden="true" />
                  {t("shell.open_kasir")}
                </Link>
              </Button>
            )}
          </div>
        </RevealItem>
      </RevealGroup>
    </header>
  );
}

"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Ellipsis, LogOut, User } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_CODES, ROLE_SETS, isRoleCode } from "@/app/domain/constants";
import { NAV_PROFILE } from "@/app/lib/nav-menu";

interface AccountMenuProps {
  /** What the button shows instead of "…": the avatar in the collapsed sidebar. */
  icon?: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Called when an item opens another page (the card of "Lainnya" closes itself). */
  onNavigate?: () => void;
}

/**
 * Menu akun di balik tombol "…" (papan Sidebar), atau foto profil di sidebar yang ciut. Isinya Profil dan Keluar
 * (SPEC 4.11), ditambah fitur kerangka lama yang tidak punya tempat di papan:
 *   - pilihan bahasa (dulu tombol bendera di header);
 *   - Mode Cermin "Lihat sebagai" untuk admin (dulu kotak di sidebar).
 */
export function AccountMenu({ icon, side = "top", align = "end", onNavigate }: AccountMenuProps) {
  const { t, lang, setLang } = useTranslation();
  const { role, actualRole, switchView, logout } = useAuth();

  // Mode Cermin hanya untuk admin (SPEC 2); AuthContext.switchView menolak peran lain.
  const canMirror = actualRole === ROLE_CODES.admin;
  const viewAsOptions = [ROLE_CODES.admin, ...ROLE_SETS.mirrorTargets];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Tip text={t("shell.account.menu")}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("shell.account.menu")}
            className="hover:bg-bg-muted"
          >
            {icon ?? <Ellipsis className="size-4.5" aria-hidden="true" />}
          </Button>
        </Tip>
      </DropdownMenuTrigger>

      <DropdownMenuContent side={side} align={align}>
        <DropdownMenuItem asChild onSelect={onNavigate}>
          <Link href={NAV_PROFILE.path}>
            <User aria-hidden="true" />
            {t(NAV_PROFILE.labelKey)}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("common.language")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={lang}
          onValueChange={(value) => setLang(value === "EN" ? "EN" : "ID")}
        >
          <DropdownMenuRadioItem value="ID">
            {t("common.indonesian")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="EN">
            {t("common.english")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>

        {canMirror && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("shell.account.mirror")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={role}
              onValueChange={(value) => {
                if (isRoleCode(value)) switchView(value);
              }}
            >
              {viewAsOptions.map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  {option === ROLE_CODES.admin ? t("shell.account.mirror_self") : t(`um.role.${option}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void logout()}>
          <LogOut aria-hidden="true" />
          {t("shell.account.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

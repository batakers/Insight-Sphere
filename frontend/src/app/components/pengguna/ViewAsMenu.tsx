"use client";

import { Eye } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/app/components/ui/dropdown-menu";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_CODES, ROLE_SETS, isRoleCode } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";

/**
 * "Lihat sebagai" (board Pengguna): Mode Cermin with the same options and
 * rule as the account menu (`AccountMenu.tsx`). Admin only (SPEC 2); the
 * mirror session itself is started and ended by `AuthContext.switchView`
 * and the server, which keeps it read-only for 30 minutes.
 */
export function ViewAsMenu() {
  const { t } = useTranslation();
  const { role, actualRole, switchView } = useAuth();

  // Mode Cermin hanya untuk admin (SPEC 2); AuthContext.switchView menolak peran lain.
  const canMirror = actualRole === ROLE_CODES.admin;
  if (!canMirror) return null;
  const options = [ROLE_CODES.admin, ...ROLE_SETS.mirrorTargets];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <Eye aria-hidden="true" />
          {t("pengguna.view_as.button")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t("pengguna.view_as.label")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={role}
          onValueChange={(value) => {
            if (isRoleCode(value)) switchView(value);
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {option === ROLE_CODES.admin ? t("pengguna.view_as.self") : t(`pengguna.role.${option}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";

import { DropdownMenu } from "radix-ui";
import { Check, Eye } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_CODES, ROLE_SETS, isRoleCode } from "@/app/domain/constants";
import { useTranslation } from "@/app/i18n";
import { Z } from "@/app/lib/elevation";
import { M } from "@/app/lib/motion";
import { SHELL_MENU } from "@/app/lib/nav";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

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
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className={PENGGUNA.outlineButton}>
          <Eye className={SIZE.iconMd} aria-hidden="true" />
          {t("pengguna.view_as.button")}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className={cn(Z.popover, SHELL_MENU.content, M.dropdownEnter)}
        >
          <DropdownMenu.Label className={SHELL_MENU.label}>{t("pengguna.view_as.label")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={role}
            onValueChange={(value) => {
              if (isRoleCode(value)) switchView(value);
            }}
          >
            {options.map((option) => (
              <DropdownMenu.RadioItem key={option} value={option} className={SHELL_MENU.item}>
                {option === ROLE_CODES.admin ? t("pengguna.view_as.self") : t(`pengguna.role.${option}`)}
                <DropdownMenu.ItemIndicator className={SHELL_MENU.indicator}>
                  <Check className={SIZE.iconSm} aria-hidden="true" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

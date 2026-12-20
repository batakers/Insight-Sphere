"use client";

import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { Check, Ellipsis, LogOut, PanelLeftClose, PanelLeftOpen, User } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_CODES, ROLE_SETS, isRoleCode } from "@/app/domain/constants";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { SHELL_MENU } from "@/app/lib/nav";
import { Z } from "@/app/lib/elevation";
import { M } from "@/app/lib/motion";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

interface AccountMenuProps {
  /** Sidebar only: whether it is collapsed, and how to toggle it. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Override the trigger look (the phone menu uses the outlined round button). */
  triggerClassName?: string;
  /** Called when an item opens another page (the phone menu closes itself). */
  onNavigate?: () => void;
}

/**
 * Menu akun di balik tombol "…" (papan Sidebar). Isinya Profil dan Keluar
 * (SPEC 4.11), ditambah fitur kerangka lama yang tidak punya tempat di papan:
 *   - pilihan bahasa (dulu tombol bendera di header);
 *   - Mode Cermin "Lihat sebagai" untuk admin (dulu kotak di sidebar);
 *   - ciutkan atau lebarkan sidebar (dulu tombol di bawah sidebar).
 */
export function AccountMenu({
  collapsed = false,
  onToggleCollapsed,
  side = "top",
  align = "end",
  triggerClassName,
  onNavigate,
}: AccountMenuProps) {
  const { t, lang, setLang } = useTranslation();
  const { role, actualRole, switchView, logout } = useAuth();

  // Mode Cermin hanya untuk admin (SPEC 2); AuthContext.switchView menolak peran lain.
  const canMirror = actualRole === ROLE_CODES.admin;
  const viewAsOptions = [ROLE_CODES.admin, ...ROLE_SETS.mirrorTargets];

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={t("shell.account.menu")}
          title={t("shell.account.menu")}
          className={triggerClassName ?? SHELL_MENU.trigger}
        >
          <Ellipsis className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className={cn(Z.popover, SHELL_MENU.content, M.dropdownEnter)}
        >
          <DropdownMenu.Item asChild className={SHELL_MENU.item} onSelect={onNavigate}>
            <Link href={NAV_PROFILE.path}>
              <User className={SIZE.iconMd} aria-hidden="true" />
              {t(NAV_PROFILE.labelKey)}
            </Link>
          </DropdownMenu.Item>

          <DropdownMenu.Separator className={SHELL_MENU.separator} />
          <DropdownMenu.Label className={SHELL_MENU.label}>{t("common.language")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={lang}
            onValueChange={(value) => setLang(value === "EN" ? "EN" : "ID")}
          >
            <DropdownMenu.RadioItem value="ID" className={SHELL_MENU.item}>
              {t("common.indonesian")}
              <DropdownMenu.ItemIndicator className={SHELL_MENU.indicator}>
                <Check className={SIZE.iconSm} aria-hidden="true" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="EN" className={SHELL_MENU.item}>
              {t("common.english")}
              <DropdownMenu.ItemIndicator className={SHELL_MENU.indicator}>
                <Check className={SIZE.iconSm} aria-hidden="true" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>

          {canMirror && (
            <>
              <DropdownMenu.Separator className={SHELL_MENU.separator} />
              <DropdownMenu.Label className={SHELL_MENU.label}>{t("shell.account.mirror")}</DropdownMenu.Label>
              <DropdownMenu.RadioGroup
                value={role}
                onValueChange={(value) => {
                  if (isRoleCode(value)) switchView(value);
                }}
              >
                {viewAsOptions.map((option) => (
                  <DropdownMenu.RadioItem key={option} value={option} className={SHELL_MENU.item}>
                    {option === ROLE_CODES.admin ? t("shell.account.mirror_self") : t(`um.role.${option}`)}
                    <DropdownMenu.ItemIndicator className={SHELL_MENU.indicator}>
                      <Check className={SIZE.iconSm} aria-hidden="true" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </>
          )}

          {onToggleCollapsed && (
            <>
              <DropdownMenu.Separator className={SHELL_MENU.separator} />
              <DropdownMenu.Item className={SHELL_MENU.item} onSelect={onToggleCollapsed}>
                {collapsed ? (
                  <PanelLeftOpen className={SIZE.iconMd} aria-hidden="true" />
                ) : (
                  <PanelLeftClose className={SIZE.iconMd} aria-hidden="true" />
                )}
                {collapsed ? t("shell.account.expand") : t("shell.account.collapse")}
              </DropdownMenu.Item>
            </>
          )}

          <DropdownMenu.Separator className={SHELL_MENU.separator} />
          <DropdownMenu.Item className={SHELL_MENU.item} onSelect={() => void logout()}>
            <LogOut className={SIZE.iconMd} aria-hidden="true" />
            {t("shell.account.logout")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

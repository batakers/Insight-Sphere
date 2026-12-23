"use client";

import { Popover } from "radix-ui";
import { CircleHelp } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { SHELL_MENU, TOPBAR } from "@/app/lib/nav";
import { Z } from "@/app/lib/elevation";
import { M } from "@/app/lib/motion";
import { SIZE } from "@/app/lib/spacing";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";

/**
 * Tombol Bantuan di bar atas dan sidebar geser HP. Belum ada halaman bantuan,
 * jadi isinya pintasan keyboard yang memang ada (Ctrl K, Esc) dan arahan ke
 * admin toko.
 */
export function HelpButton({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={t("shell.help")}
          title={t("shell.help")}
          className={cn(TOPBAR.iconButton, className)}
        >
          <CircleHelp className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className={cn(Z.popover, SHELL_MENU.popover, M.popoverEnter)}
        >
          <p className={T.bodyEmphasis}>{t("shell.help.title")}</p>
          <dl className="mt-3 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <dt className={cn(T.small, "text-text-strong")}>{t("shell.help.search")}</dt>
              <dd>
                <kbd className={SHELL_MENU.kbd}>{t("shell.search.shortcut")}</kbd>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className={cn(T.small, "text-text-strong")}>{t("shell.help.escape")}</dt>
              <dd>
                <kbd className={SHELL_MENU.kbd}>{t("shell.help.escape_key")}</kbd>
              </dd>
            </div>
          </dl>
          <p className={cn(T.caption, "mt-3 border-t border-border-divider pt-3 text-text-secondary")}>
            {t("shell.help.contact")}
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

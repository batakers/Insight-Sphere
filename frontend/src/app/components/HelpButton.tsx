"use client";

import { CircleHelp } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Kbd } from "@/app/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/app/components/ui/popover";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";

const SHORTCUTS = [
  { label: "shell.help.search", keys: "shell.search.shortcut" },
  { label: "shell.help.escape", keys: "shell.help.escape_key" },
] as const;

/**
 * Tombol Bantuan di bar atas dan di "Lainnya" di bar kelompok. Belum ada halaman bantuan,
 * jadi isinya pintasan keyboard yang memang ada (Ctrl K, Esc) dan arahan ke
 * admin toko.
 */
export function HelpButton({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Tip text={t("shell.help")}>
          <Button variant="outline" size="icon" aria-label={t("shell.help")} className={className}>
            <CircleHelp className="size-4.5" aria-hidden="true" />
          </Button>
        </Tip>
      </PopoverTrigger>
      <PopoverContent aria-label={t("shell.help.title")} className="w-72">
        <p className={cn(T.bodyEmphasis, "m-0")}>{t("shell.help.title")}</p>
        <dl className="mt-3 mb-0 space-y-2.5">
          {SHORTCUTS.map(({ label, keys }) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className={cn(T.small, "text-text-strong")}>{t(label)}</dt>
              <dd className="m-0">
                <Kbd>{t(keys)}</Kbd>
              </dd>
            </div>
          ))}
        </dl>
        <p className={cn(T.caption, "mt-3 mb-0 border-t border-border-divider pt-3 text-text-secondary")}>
          {t("shell.help.contact")}
        </p>
      </PopoverContent>
    </Popover>
  );
}

"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search, SearchX, Package, BarChart3, Settings, BrainCircuit, ShoppingCart,
  Hash, ChevronRight,
} from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  useCommandState,
} from "@/app/components/ui/command";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/app/components/ui/dialog";
import { Empty, EmptyDescription, EmptyMedia } from "@/app/components/ui/empty";
import { ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { Kbd } from "@/app/components/ui/kbd";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { TOPBAR } from "@/app/lib/nav";
import { buildNavMenu, buildQuickActions } from "@/app/lib/nav-menu";
import { useAuth } from "@/app/context/AuthContext";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { NAV_ICONS } from "./navIcons";

// ---- Types ----

interface PaletteItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ElementType;
  action: () => void;
  group: "pages" | "actions" | "settings";
  keywords?: string;
}

// ---- Helpers ----

const GROUPS = ["pages", "actions", "settings"] as const;

const QUICK_ACTION_ICONS: Record<string, React.ElementType> = {
  "add-product": Package,
  "new-sale": ShoppingCart,
  "view-report": BarChart3,
  forecast: BrainCircuit,
  "settings-profile": Settings,
  "settings-security": Settings,
};

function ResultCount() {
  const { t } = useTranslation();
  const count = useCommandState((state) => state.filtered.count);
  return (
    <p role="status" className={cn(T.caption, "m-0 text-text-secondary tabular-nums")}>
      {t("cmd.results", { count })}
    </p>
  );
}

// ---- Main Component ----

/**
 * Pencarian halaman dan aksi (Ctrl K / Cmd K). Pemicunya berupa kolom cari di
 * bar atas (R2); `triggerClassName` mengatur tampilannya per lebar layar.
 * Daftar halaman dan aksi cepat mengikuti aturan peran di routes.tsx, sama
 * dengan sidebar: aksi yang membuka halaman terlarang tidak ditampilkan.
 *
 * Jendelanya Dialog Radix: fokus tertahan di dalam, dan Esc ditandai
 * `preventDefault` sebelum pendengar Mode Cermin di window, jadi menutup
 * pencarian tidak sekaligus mengakhiri Mode Cermin.
 */
export function CommandPalette({ triggerClassName }: { triggerClassName?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { role } = useAuth();
  const { t } = useTranslation();

  const handleOpenChange = (next: boolean) => {
    if (next) setQuery("");
    setOpen(next);
  };

  // Build items list
  const items: PaletteItem[] = [
    // Pages from the Ritma menu (same role rules as the sidebar)
    ...buildNavMenu(routes, role).flatMap((group) => group.items).map((item) => ({
      id: item.id,
      label: t(item.labelKey),
      icon: NAV_ICONS[item.id] ?? Hash,
      group: "pages" as const,
      keywords: `${item.path} ${t(item.route.labelKey)}`,
      action: () => { router.push(item.path); setOpen(false); },
    })),
    // Quick actions and settings, kept only when their route allows the role
    ...buildQuickActions(routes, role).map((action) => ({
      id: action.id,
      label: t(action.labelKey),
      description: t(action.descriptionKey),
      icon: QUICK_ACTION_ICONS[action.id] ?? Hash,
      group: action.group,
      keywords: action.keywords,
      action: () => { router.push(action.path); setOpen(false); },
    })),
  ];

  // Keyboard shortcut Cmd/Ctrl+K (capture phase, so it also works inside a dialog).
  const onShortcut = useEffectEvent(() => handleOpenChange(!open));
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onShortcut();
      }
    };
    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, []);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-keyshortcuts="Control+K Meta+K"
          className={triggerClassName ?? TOPBAR.search}
        >
          <Search className="size-4 shrink-0 text-text-strong" aria-hidden="true" />
          <span className="min-w-0 truncate">{t("shell.search.placeholder")}</span>
          <Kbd className="ml-auto">{t("shell.search.shortcut")}</Kbd>
        </button>
      </DialogTrigger>

      <DialogContent aria-describedby={undefined} className="top-[15dvh] max-h-[70dvh] translate-y-0">
        <DialogTitle className="sr-only">{t("shell.search.placeholder")}</DialogTitle>

        <Command label={t("cmd.placeholder")} className="min-h-0 flex-1">
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border-divider px-4">
            <Search className="size-4 shrink-0 text-text-strong" aria-hidden="true" />
            <CommandInput value={query} onValueChange={setQuery}>
              <input
                placeholder={t("cmd.placeholder")}
                className={cn(T.input, "min-w-0 flex-1 border-none bg-transparent text-text-primary outline-none placeholder:text-text-secondary")}
              />
            </CommandInput>
            <Kbd>{t("shell.help.escape_key")}</Kbd>
          </div>

          <CommandEmpty asChild>
            <Empty className="py-10">
              <EmptyMedia>
                <SearchX />
              </EmptyMedia>
              <EmptyDescription>{t("cmd.empty", { query })}</EmptyDescription>
            </Empty>
          </CommandEmpty>
          <CommandList label={t("cmd.placeholder")} className="min-h-0 flex-1 py-2">
            {GROUPS.map((group) => (
              <CommandGroup key={group} heading={t(`cmd.group.${group}`)}>
                {items
                  .filter((item) => item.group === group)
                  .map((item) => (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      keywords={[item.label, item.description ?? "", item.keywords ?? ""]}
                      onSelect={item.action}
                      className="rounded-none px-4"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-muted text-action-ink transition-colors pointer-fine:group-data-[selected=true]/item:bg-brand-lime pointer-fine:group-data-[selected=true]/item:text-on-lime">
                        <item.icon className="size-4" aria-hidden="true" />
                      </span>
                      <ItemContent>
                        <ItemTitle className={cn(T.bodyEmphasis, "truncate text-text-primary")}>{item.label}</ItemTitle>
                        {item.description ? <ItemDescription className="truncate">{item.description}</ItemDescription> : null}
                      </ItemContent>
                      <ChevronRight
                        className="hidden size-4 shrink-0 text-text-strong pointer-fine:group-data-[selected=true]/item:block"
                        aria-hidden="true"
                      />
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
          </CommandList>

          <div className="flex shrink-0 items-center justify-between border-t border-border-divider px-4 py-2.5">
            <div className={cn(T.caption, "flex items-center gap-3 text-text-secondary")}>
              <span className="flex items-center gap-1">
                <Kbd>↑↓</Kbd> {t("cmd.hint.nav")}
              </span>
              <span className="flex items-center gap-1">
                <Kbd>↵</Kbd> {t("cmd.hint.open")}
              </span>
            </div>
            <ResultCount />
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

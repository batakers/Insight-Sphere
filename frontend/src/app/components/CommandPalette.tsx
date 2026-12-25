"use client";

import { useEffect, useEffectEvent, useState } from "react";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/app/components/ui/dialog";
import { Kbd } from "@/app/components/ui/kbd";
import { TOPBAR } from "@/app/lib/nav";
import { useTranslation } from "@/app/i18n";

const loadMenu = () => import("./CommandMenu");
/** The height of the search field, so the window does not start as a line. */
const CommandMenu = dynamic(() => loadMenu().then((module) => module.CommandMenu), {
  ssr: false,
  loading: () => <div className="h-14" />,
});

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
  const { t } = useTranslation();

  // Keyboard shortcut Cmd/Ctrl+K (capture phase, so it also works inside a dialog).
  const onShortcut = useEffectEvent(() => setOpen(!open));
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Control" || e.key === "Meta") void loadMenu();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onShortcut();
      }
    };
    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          onPointerEnter={() => void loadMenu()}
          onFocus={() => void loadMenu()}
          aria-keyshortcuts="Control+K Meta+K"
          className={triggerClassName ?? TOPBAR.search}
        >
          <Search className="size-4 shrink-0 text-text-strong" aria-hidden="true" />
          <span className="min-w-0 truncate">{t("shell.search.placeholder")}</span>
          <Kbd className="ml-auto pointer-coarse:hidden">{t("shell.search.shortcut")}</Kbd>
        </button>
      </DialogTrigger>

      <DialogContent aria-describedby={undefined} className="top-[15dvh] max-h-[70dvh] translate-y-0">
        <DialogTitle className="sr-only">{t("shell.search.placeholder")}</DialogTitle>

        <CommandMenu onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

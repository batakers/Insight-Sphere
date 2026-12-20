"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search, Package, BarChart3, Settings, BrainCircuit, ShoppingCart,
  Hash, ChevronRight, Zap,
} from "lucide-react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { Z } from "@/app/lib/elevation";
import { M } from "@/app/lib/motion";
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

function fuzzyMatch(query: string, target: string): boolean {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (!q) return true;
  if (t.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

const QUICK_ACTION_ICONS: Record<string, React.ElementType> = {
  "add-product": Package,
  "new-sale": ShoppingCart,
  "view-report": BarChart3,
  forecast: BrainCircuit,
  "settings-profile": Settings,
  "settings-security": Settings,
};

// ---- Main Component ----

/**
 * Pencarian halaman dan aksi (Ctrl K / Cmd K). Pemicunya berupa kolom cari di
 * bar atas (R2); `triggerClassName` mengatur tampilannya per lebar layar.
 * Daftar halaman dan aksi cepat mengikuti aturan peran di routes.tsx, sama
 * dengan sidebar: aksi yang membuka halaman terlarang tidak ditampilkan.
 *
 * Esc ditangani di fase capture dan ditandai `preventDefault`, sebelum
 * pendengar Mode Cermin di window, jadi menutup pencarian tidak sekaligus
 * mengakhiri Mode Cermin.
 */
export function CommandPalette({ triggerClassName }: { triggerClassName?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { role } = useAuth();
  const { t } = useTranslation();

  const openPalette = useCallback(() => {
    setQuery("");
    setActiveIdx(0);
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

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

  const filtered = items.filter(item =>
    fuzzyMatch(query, item.label + " " + (item.keywords ?? "") + " " + (item.description ?? ""))
  );

  const grouped = (["pages", "actions", "settings"] as const)
    .map(g => ({ group: g, items: filtered.filter(i => i.group === g) }))
    .filter(g => g.items.length > 0);

  const flatList = grouped.flatMap(g => g.items);

  // Keyboard shortcut Cmd/Ctrl+K, and Esc to close (capture phase).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) {
          setOpen(false);
        } else {
          openPalette();
        }
      }
      if (e.key === "Escape" && open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", handler, true);
    return () => document.removeEventListener("keydown", handler, true);
  }, [open, openPalette]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, flatList.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      flatList[activeIdx]?.action();
    }
  };

  // Scroll active item into view
  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  return (
    <>
      <button
        type="button"
        aria-label={t("shell.search.open")}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={openPalette}
        className={triggerClassName ?? TOPBAR.search}
      >
        <Search className="size-4 shrink-0 text-text-strong" aria-hidden="true" />
        <span className="min-w-0 truncate">{t("shell.search.placeholder")}</span>
        <kbd className={TOPBAR.kbd}>{t("shell.search.shortcut")}</kbd>
      </button>

      {open && (
        <>
          {/* Backdrop */}
          <div
            className={cn(Z.modal, "fixed inset-0 bg-black/40", M.backdropEnter)}
            onClick={() => setOpen(false)}
          />

          {/* Palette */}
          <div
            className={cn(
              Z.popover,
              "fixed left-1/2 top-[15dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2",
              M.dropdownEnter,
            )}
          >
            <div className="overflow-hidden rounded-3xl border border-border-panel bg-bg-panel text-text-primary shadow-e3 dark:bg-bg-nested">
              {/* Search input */}
              <div className="flex h-14 items-center gap-3 border-b border-border-divider px-4">
                <Search className="size-4 shrink-0 text-text-strong" aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={e => { setQuery(e.target.value); setActiveIdx(0); }}
                  onKeyDown={handleKeyDown}
                  aria-label={t("cmd.placeholder")}
                  placeholder={t("cmd.placeholder")}
                  className={cn(T.input, "min-w-0 flex-1 border-none bg-transparent text-text-primary outline-none placeholder:text-text-secondary")}
                />
                <kbd className={TOPBAR.kbd}>{t("shell.help.escape_key")}</kbd>
              </div>

              {/* Results */}
              <div ref={listRef} className="max-h-85 overflow-y-auto overscroll-contain py-2">
                {filtered.length === 0 ? (
                  <div className="space-y-2 px-4 py-10 text-center">
                    <Zap className="mx-auto size-6 text-text-secondary" aria-hidden="true" />
                    <p className={cn(T.body, "text-text-secondary")}>{t("cmd.empty", { query })}</p>
                  </div>
                ) : (
                  grouped.map(({ group, items: groupItems }) => (
                    <div key={group}>
                      <p className={cn(T.caption, "px-4 py-1.5 text-text-secondary")}>
                        {t(`cmd.group.${group}`)}
                      </p>
                      {groupItems.map((item) => {
                        const flatIdx = flatList.indexOf(item);
                        const isActive = flatIdx === activeIdx;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-idx={flatIdx}
                            onClick={item.action}
                            onMouseEnter={() => setActiveIdx(flatIdx)}
                            className={cn(
                              "flex min-h-11 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left",
                              isActive ? "bg-bg-muted" : "hover:bg-bg-muted",
                            )}
                          >
                            <span
                              className={cn(
                                "flex size-8 shrink-0 items-center justify-center rounded-full",
                                isActive ? "bg-brand-lime text-on-lime" : "bg-bg-muted text-action-ink",
                              )}
                            >
                              <Icon className="size-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={cn(T.bodyEmphasis, "block truncate text-text-primary")}>
                                {item.label}
                              </span>
                              {item.description && (
                                <span className={cn(T.caption, "mt-0.5 block truncate text-text-secondary")}>
                                  {item.description}
                                </span>
                              )}
                            </span>
                            {isActive && (
                              <ChevronRight className="size-4 shrink-0 text-text-strong" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-border-divider px-4 py-2.5">
                <div className={cn(T.caption, "flex items-center gap-3 text-text-secondary")}>
                  <span className="flex items-center gap-1">
                    <kbd className={TOPBAR.kbd}>↑↓</kbd> {t("cmd.hint.nav")}
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className={TOPBAR.kbd}>↵</kbd> {t("cmd.hint.open")}
                  </span>
                </div>
                <p className={cn(T.caption, "text-text-secondary tabular-nums")}>
                  {t("cmd.results", { count: flatList.length })}
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}

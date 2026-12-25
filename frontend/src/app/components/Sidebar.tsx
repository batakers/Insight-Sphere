"use client";

import { useEffect, useId, useRef, useState, type FocusEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { RevealGroup, RevealItem } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { Z } from "@/app/lib/elevation";
import { NAV_PROFILE, syncMenuSheet, type MenuSheetState } from "@/app/lib/nav-menu";
import { SIDEBAR } from "@/app/lib/nav";
import { LAYOUT_CLASS } from "@/app/lib/layout";
import { cn } from "@/app/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { BranchLabel } from "./BranchLabel";
import { ConnectionStatus } from "./ConnectionStatus";
import { RitmaLogo } from "./RitmaLogo";
import { SidebarNav } from "./SidebarNav";

/**
 * Sidebar Ritma untuk layar >= 1024 px (DESIGN 3): deretan ikon yang selalu
 * ada, dan melebar di atas halaman saat tombolnya ditekan. Halaman tidak
 * bergeser, hanya meredup. Menu tertutup lagi lewat tombolnya, Esc, ketukan di
 * luar, fokus yang keluar, atau halaman baru. Di bawah 1024 px menu ini
 * pindah ke MobileMenu.
 */
export function Sidebar() {
  const pathname = usePathname() || "/";
  const [menu, setMenu] = useState<MenuSheetState>(() => ({ open: false, pathname }));
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navId = useId();

  // A new page closes the menu, the same way as the phone drawer (MobileMenu).
  const current = syncMenuSheet(menu, pathname);
  if (current !== menu) setMenu(current);
  const { open } = current;
  const close = () => setMenu({ open: false, pathname });

  const { t } = useTranslation();
  const { user, role, actualRole } = useAuth();

  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const roleLabel = t(`um.role.${actualRole ?? role}`);
  const toggleLabel = t(open ? "shell.account.collapse" : "shell.account.expand");

  // On the document: Safari does not focus a clicked button, so the key may not start in the sidebar.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // The account menu inside handles its own Esc first.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setMenu({ open: false, pathname });
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, pathname]);

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    // The account menu is drawn outside the sidebar, but belongs to it.
    if (!open || !next || event.currentTarget.contains(next) || next.closest("[role=menu]")) return;
    close();
  };

  const avatar = (
    <span className={SIDEBAR.avatar} aria-hidden="true">
      {initial}
    </span>
  );

  return (
    <div className={cn("relative h-full shrink-0", LAYOUT_CLASS.sidebarCollapsed)}>
      <div
        aria-hidden="true"
        onClick={close}
        className={cn(Z.overlay, SIDEBAR.scrim, !open && "pointer-events-none opacity-0")}
      />
      <aside
        onBlur={onBlur}
        className={cn(
          Z.modal,
          SIDEBAR.aside,
          open ? LAYOUT_CLASS.sidebarExpanded : LAYOUT_CLASS.sidebarCollapsed,
        )}
      >
        <RevealGroup once="sidebar" className="contents">
          <RevealItem className="flex shrink-0 items-center gap-2">
            <Tip side="right" text={open ? undefined : toggleLabel}>
              <Button
                ref={toggleRef}
                variant="outline"
                size="icon"
                aria-label={t(open ? "shell.account.collapse" : "shell.account.expand")}
                aria-expanded={open}
                aria-controls={navId}
                onClick={() => setMenu({ open: !open, pathname })}
              >
                <Menu className="size-4.5" aria-hidden="true" />
              </Button>
            </Tip>
            {open ? (
              <Link href="/" onClick={close} aria-label={t("shell.home_link")} className={SIDEBAR.logoLink}>
                <RitmaLogo className={SIDEBAR.logo} />
              </Link>
            ) : null}
          </RevealItem>

          <RevealItem className="shrink-0">
            <BranchLabel collapsed={!open} className={SIDEBAR.branchRail} />
          </RevealItem>

          <RevealItem id={navId} className="flex min-h-0 flex-1 flex-col">
            <SidebarNav collapsed={!open} onNavigate={close} />
          </RevealItem>

          <RevealItem className={SIDEBAR.footer}>
            <ConnectionStatus collapsed={!open} />
            {!open ? (
              <AccountMenu side="right" align="end" icon={avatar} />
            ) : (
              <div className={SIDEBAR.profile}>
                {avatar}
                <Link href={NAV_PROFILE.path} onClick={close} className={SIDEBAR.profileLink}>
                  <span className={SIDEBAR.profileName}>{name}</span>
                  <span className={SIDEBAR.profileMeta}>
                    {t("shell.account.view_profile", { role: roleLabel })}
                  </span>
                </Link>
                <AccountMenu onNavigate={close} />
              </div>
            )}
          </RevealItem>
        </RevealGroup>
      </aside>
    </div>
  );
}

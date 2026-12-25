"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Menu } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { RevealGroup, RevealItem } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { SIDEBAR } from "@/app/lib/nav";
import { LAYOUT_CLASS } from "@/app/lib/layout";
import { EASE_OUT, MOTION_MS } from "@/app/lib/motion";
import { cn } from "@/app/lib/utils";
import { AccountMenu } from "./AccountMenu";
import { BranchLabel } from "./BranchLabel";
import { ConnectionStatus } from "./ConnectionStatus";
import { RitmaLogo } from "./RitmaLogo";
import { SidebarNav } from "./SidebarNav";

const SIDEBAR_KEY = "sidebar_collapsed";

/** Private browsing may refuse localStorage; the sidebar is wide then. */
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Sidebar Ritma untuk layar >= 1024 px (DESIGN 3): lebar dengan nama menu di
 * samping halaman, dan bisa diciutkan jadi deretan ikon. Pilihannya disimpan
 * di browser. Ikon tidak berpindah tempat di kedua keadaan. Di bawah 1024 px
 * menu ini pindah ke MobileMenu.
 */
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const boxRef = useRef<HTMLDivElement>(null);
  const calm = useReducedMotion();
  const navId = useId();

  const { t } = useTranslation();
  const { user, role, actualRole } = useAuth();

  const name = user?.name || user?.username || "";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const roleLabel = t(`um.role.${actualRole ?? role}`);
  const toggleLabel = t(collapsed ? "shell.account.expand" : "shell.account.collapse");

  const toggle = () => {
    const next = !collapsed;
    const box = boxRef.current;
    const before = box?.offsetWidth ?? 0;
    flushSync(() => setCollapsed(next));
    // The page takes its new size once and then slides along with the edge of the
    // sidebar. Resizing it at every step makes the charts and tables stutter.
    if (box && !calm) {
      box.nextElementSibling?.animate([{ translate: `${before - box.offsetWidth}px` }, { translate: "0px" }], {
        duration: MOTION_MS.sidebar,
        easing: `cubic-bezier(${EASE_OUT.join(", ")})`,
      });
    }
    try {
      window.localStorage.setItem(SIDEBAR_KEY, String(next));
    } catch {
      // Not saved: the next visit starts wide.
    }
  };

  const avatar = (
    <span className={SIDEBAR.avatar} aria-hidden="true">
      {initial}
    </span>
  );

  const width = collapsed ? LAYOUT_CLASS.sidebarCollapsed : LAYOUT_CLASS.sidebarExpanded;

  return (
    <div ref={boxRef} className={cn("relative h-full shrink-0", width)}>
      <aside className={cn(SIDEBAR.aside, width)}>
        <RevealGroup once="sidebar" className="contents">
          <RevealItem className="flex shrink-0 items-center gap-2">
            <Tip side="right" text={collapsed ? toggleLabel : undefined}>
              <Button
                variant="outline"
                size="icon"
                aria-label={toggleLabel}
                aria-expanded={!collapsed}
                aria-controls={navId}
                onClick={toggle}
              >
                <Menu className="size-4.5" aria-hidden="true" />
              </Button>
            </Tip>
            {collapsed ? null : (
              <Link href="/" aria-label={t("shell.home_link")} className={SIDEBAR.logoLink}>
                <RitmaLogo className={SIDEBAR.logo} />
              </Link>
            )}
          </RevealItem>

          <RevealItem className="shrink-0">
            <BranchLabel collapsed={collapsed} className={SIDEBAR.branchRail} />
          </RevealItem>

          <RevealItem id={navId} className="flex min-h-0 flex-1 flex-col">
            <SidebarNav collapsed={collapsed} />
          </RevealItem>

          <RevealItem className={SIDEBAR.footer}>
            <ConnectionStatus collapsed={collapsed} />
            {collapsed ? (
              <AccountMenu side="right" align="end" icon={avatar} />
            ) : (
              <div className={SIDEBAR.profile}>
                {avatar}
                <Link href={NAV_PROFILE.path} className={SIDEBAR.profileLink}>
                  <span className={SIDEBAR.profileName}>{name}</span>
                  <span className={SIDEBAR.profileMeta}>
                    {t("shell.account.view_profile", { role: roleLabel })}
                  </span>
                </Link>
                <AccountMenu />
              </div>
            )}
          </RevealItem>
        </RevealGroup>
      </aside>
    </div>
  );
}

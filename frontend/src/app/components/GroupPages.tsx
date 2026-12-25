"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { routes } from "@/app/routes";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { buildNavMenu, buildBarTabs } from "@/app/lib/nav-menu";
import { GROUP_BAR } from "@/app/lib/nav";
import { matchesRoutePrefix } from "@/app/lib/route-policy";
import { cn } from "@/app/lib/utils";
import { ActivePill } from "./motion/ActivePill";

/**
 * Halaman lain di kelompok yang sama, di atas isi halaman di HP dan tablet
 * (DESIGN 12). Bar kelompok (GroupBar) membuka halaman utama kelompoknya, dan deretan ini
 * membuka sisanya, misalnya Transaksi, Shift & kas, Antrian, dan Promo.
 */
export function GroupPages() {
  const pathname = usePathname() || "/";
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowRef = useRef<HTMLElement>(null);

  const group = buildBarTabs(buildNavMenu(routes, role)).find(
    (tab) => tab.id !== "more" && tab.items.some((item) => matchesRoutePrefix(pathname, item.path)),
  );
  const activeId = group?.items.find((item) => matchesRoutePrefix(pathname, item.path))?.id ?? null;

  // On a narrow phone the open page may lie outside the row.
  useEffect(() => {
    rowRef.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [activeId]);

  if (!group || group.items.length < 2) return null;

  return (
    <nav ref={rowRef} aria-label={t(group.labelKey)} className={GROUP_BAR.tabs}>
      <div className="relative flex w-max gap-1">
        <ActivePill selector="[aria-current=page]" activeKey={activeId} className="rounded-full bg-bg-muted" />
        {group.items.map((item) => (
          <Link
            key={item.id}
            href={item.path}
            aria-current={item.id === activeId ? "page" : undefined}
            className={cn(GROUP_BAR.tabLink, item.id === activeId && "font-medium text-text-primary")}
          >
            {t(item.labelKey)}
          </Link>
        ))}
      </div>
    </nav>
  );
}

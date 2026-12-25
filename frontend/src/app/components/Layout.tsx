"use client";

import { useBreakpoint } from "@/app/lib/responsive";
import { Sidebar } from "./Sidebar";
import { SkipLink } from "./SkipLink";
import { Header } from "./Header";
import { MirrorModeBanner } from "./MirrorModeBanner";
import { PageFade } from "./motion/PageFade";
import { GroupBar } from "./GroupBar";
import { GroupPages } from "./GroupPages";
import { RouteGuard } from "./RouteGuard";
import { usePathname } from "next/navigation";
import { getShellMode } from "@/app/lib/route-policy";
import { SAFE_AREA } from "@/app/lib/layout";
import { cn } from "@/app/lib/utils";
import { useThemeColorSync } from "@/app/hooks/useThemeColorSync";

interface LayoutProps {
  children: React.ReactNode;
}

/**
 * Kerangka aplikasi Ritma (R2).
 *
 * - public: login dan undangan, tanpa kerangka.
 * - fullscreen: Kasir, layar penuh tanpa sidebar dan bar atas (SPEC 4.11),
 *   dari tepi ke tepi seperti papan "Kasir" (R4).
 * - app: sidebar di >= 1024 px (bisa diciutkan jadi deretan ikon). Di
 *   bawahnya bar kelompok (GroupBar): di sisi kiri di tablet, di bawah di HP.
 *
 * Tinggi memakai 100dvh (`h-dvh`) supaya mengikuti bar browser di HP.
 * Dengan `viewport-fit=cover`, sisi kiri dan kanan isi halaman memakai jarak
 * aman layar berponi (SAFE_AREA), dan Kasir layar penuh memakai keempatnya.
 */
export function Layout({ children }: LayoutProps) {
  const pathname = usePathname();
  const shellMode = getShellMode(pathname);
  const wide = useBreakpoint("lg");
  useThemeColorSync();

  if (shellMode === "public") {
    return (
      <div className="min-h-dvh w-full bg-bg-page font-sans text-text-primary antialiased">
        <RouteGuard>{children}</RouteGuard>
      </div>
    );
  }

  if (shellMode === "fullscreen") {
    return (
      <div className={cn("flex h-dvh w-full overflow-hidden bg-bg-page font-sans text-text-primary antialiased", SAFE_AREA.all)}>
        <SkipLink />
        <RouteGuard>
          <MirrorModeBanner />
          <main id="main-content" className="h-full min-w-0 flex-1 overflow-hidden text-text-primary">
            {children}
          </main>
        </RouteGuard>
      </div>
    );
  }

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-bg-page font-sans text-text-primary">
      <SkipLink />
      <RouteGuard>
        {wide ? <Sidebar /> : <GroupBar />}

        <div className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          <MirrorModeBanner />
          <Header />
          <main
            id="main-content"
            className={cn(
              "flex-1 overflow-y-auto text-text-primary",
              // A focused field scrolls clear of the phone bar and of a bar that sticks to the bottom.
              "scroll-pb-24 has-[[data-sticky-bar]]:scroll-pb-44 md:scroll-pb-0 md:has-[[data-sticky-bar]]:scroll-pb-28",
              SAFE_AREA.phoneBar,
              "lg:pb-12",
              SAFE_AREA.page,
            )}
          >
            {/* The room above the page is in here: on the scrolling box it would hold sticky table titles below the edge. */}
            <div className="mx-auto w-full max-w-[1920px] pt-4 md:pt-6 lg:pt-1.5">
              {wide ? null : <GroupPages />}
              <PageFade>{children}</PageFade>
            </div>
          </main>
        </div>
      </RouteGuard>
    </div>
  );
}

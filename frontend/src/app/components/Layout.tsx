"use client";

import { useBreakpoint } from "@/app/lib/responsive";
import { Sidebar } from "./Sidebar";
import { SkipLink } from "./SkipLink";
import { Header } from "./Header";
import { MirrorModeBanner } from "./MirrorModeBanner";
import { PageFade } from "./motion/PageFade";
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
 * - app: sidebar di >= 1024 px (deretan ikon yang bisa melebar); di bawahnya hanya bar atas dengan
 *   tombol sidebar geser (MobileMenu).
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
    <div className="flex h-dvh w-full overflow-hidden bg-bg-page font-sans text-text-primary">
      <SkipLink />
      <RouteGuard>
        {/* From 1024 px; below that the top bar opens MobileMenu, and a hidden sidebar would only cost time. */}
        {wide ? <Sidebar /> : null}

        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          <MirrorModeBanner />
          <Header />
          <main
            id="main-content"
            className={cn("flex-1 overflow-y-auto has-[[data-sticky-bar]]:scroll-pb-28 pt-4 pb-8 text-text-primary md:pt-6 lg:pt-1.5 lg:pb-12", SAFE_AREA.page)}
          >
            <div className="mx-auto w-full max-w-[1920px]">
              <PageFade>{children}</PageFade>
            </div>
          </main>
        </div>
      </RouteGuard>
    </div>
  );
}

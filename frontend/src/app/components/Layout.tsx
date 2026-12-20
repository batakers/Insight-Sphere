"use client";

import { Sidebar } from "./Sidebar";
import { SkipLink } from "./SkipLink";
import { Header } from "./Header";
import { MirrorModeBanner } from "./MirrorModeBanner";
import { ErrorBoundary } from "./ErrorBoundary";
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
 * - app: sidebar 248 px di >= 1024 px; di bawahnya hanya bar atas dengan
 *   tombol menu layar penuh (MobileMenu).
 *
 * Tinggi memakai 100dvh (`h-dvh`) supaya mengikuti bar browser di HP.
 * Dengan `viewport-fit=cover`, sisi kiri dan kanan isi halaman memakai jarak
 * aman layar berponi (SAFE_AREA), dan Kasir layar penuh memakai keempatnya.
 */
export function Layout({ children }: LayoutProps) {
  const pathname = usePathname();
  const shellMode = getShellMode(pathname);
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
            <ErrorBoundary>
              {children}
            </ErrorBoundary>
          </main>
        </RouteGuard>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg-page font-sans text-text-primary">
      <SkipLink />
      <RouteGuard>
        {/* Sidebar from 1024 px; below that the top bar opens MobileMenu. */}
        <div className="hidden h-full lg:flex">
          <Sidebar />
        </div>

        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          <MirrorModeBanner />
          <Header />
          <main
            id="main-content"
            className={cn("flex-1 overflow-y-auto pt-4 pb-8 text-text-primary md:pt-6 lg:pt-1.5 lg:pb-12", SAFE_AREA.page)}
          >
            <div className="mx-auto w-full max-w-[1920px]">
              <ErrorBoundary>
                {children}
              </ErrorBoundary>
            </div>
          </main>
        </div>
      </RouteGuard>
    </div>
  );
}

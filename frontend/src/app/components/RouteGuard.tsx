"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/app/context/AuthContext";
import { routes } from "@/app/routes";
import { toast } from "sonner";
import { useTranslation } from "@/app/i18n";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";
import { SecureAccountGate } from "@/app/components/auth/SecureAccountGate";
import { LOGIN_PATH, isLoginPath, isPublicPath } from "@/app/lib/route-policy";

/** Rute dan semua turunannya; rute tanpa `allowedRoles` terbuka untuk semua peran. */
function mayOpen(pathname: string, role: string): boolean {
  const route = routes.find((r) =>
    r.path === "/" ? pathname === "/" : pathname === r.path || pathname.startsWith(r.path + "/")
  );
  return !route?.allowedRoles || (route.allowedRoles as readonly string[]).includes(role);
}

export function RouteGuard({ children }: { children: React.ReactNode }) {
  const { user, role, actualRole, isLoading } = useAuth();
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  // Tanpa akun, halaman berdata tidak digambar: isinya hanya akan ditolak server.
  const signedOut = !user && !isPublicPath(pathname);
  // Sama untuk halaman di luar akses perannya.
  const refused = Boolean(user) && !mayOpen(pathname, role);
  // Mode Cermin dari halaman yang tidak dimiliki peran itu: cukup pindah ke Beranda, bannernya sudah menjelaskan.
  const mirroring = role !== actualRole;

  useEffect(() => {
    if (isLoading) return;

    // 1. If not logged in and not on a public route, go to the one sign-in page (R3)
    if (signedOut) {
      router.replace(LOGIN_PATH);
      return;
    }

    // 2. If logged in but trying to access login page, redirect to home
    if (user && isLoginPath(pathname)) {
      router.push("/");
      return;
    }

    // 3. Page outside the role. `replace`: otherwise the Back button returns to it, and here again.
    if (refused) {
      if (!mirroring) {
        toast.error(t("auth.accessDenied"), {
          id: "access-denied",
          description: t("auth.access_denied_desc", { role: t(`um.role.${role}`) }),
        });
      }
      router.replace("/");
    }
  }, [user, signedOut, refused, mirroring, role, pathname, isLoading, router, t]);

  if (isLoading || signedOut || refused) {
    return (
      <div className="h-dvh w-full flex items-center justify-center bg-bg-page" role="status" aria-live="polite">
        <div className="appear-late flex flex-col items-center gap-4">
          <div className="size-10 rounded-full border-4 border-text-muted border-t-transparent motion-safe:animate-spin" />
          <p className={cn(T.caption, "text-text-secondary")}>{t("common.loading")}</p>
        </div>
      </div>
    );
  }

  if (user && !isPublicPath(pathname)) return <SecureAccountGate user={user}>{children}</SecureAccountGate>;
  return <>{children}</>;
}

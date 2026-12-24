"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/app/context/AuthContext";
import { routes } from "@/app/routes";
import { toast } from "sonner";
import { useTranslation } from "@/app/i18n";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";
import { LOGIN_PATH, isLoginPath, isPublicPath } from "@/app/lib/route-policy";

export function RouteGuard({ children }: { children: React.ReactNode }) {
  const { user, role, isLoading } = useAuth();
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  // Tanpa akun, halaman berdata tidak digambar: isinya hanya akan ditolak server.
  const signedOut = !user && !isPublicPath(pathname);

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

    // 3. Deep RBAC Check — matches exact path AND all nested sub-routes
    if (user) {
      const currentRoute = routes.find(r =>
        r.path === "/"
          ? pathname === "/"
          : pathname === r.path || pathname.startsWith(r.path + "/")
      );
      if (currentRoute && currentRoute.allowedRoles) {
        if (!(currentRoute.allowedRoles as readonly string[]).includes(role)) {
          toast.error(t("auth.accessDenied"), {
            description: t("auth.access_denied_desc", { role }),
          });
          router.push("/");
        }
      }
    }
  }, [user, signedOut, role, pathname, isLoading, router, t]);

  if (isLoading || signedOut) {
    return (
      <div className="h-dvh w-full flex items-center justify-center bg-bg-page" role="status" aria-live="polite">
        <div className="appear-late flex flex-col items-center gap-4">
          <div className="size-10 rounded-full border-4 border-text-muted border-t-transparent motion-safe:animate-spin" />
          <p className={cn(T.caption, "text-text-secondary")}>{t("common.loading")}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

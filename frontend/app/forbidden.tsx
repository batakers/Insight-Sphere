"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, House, ShieldOff } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { STATUS_PAGE } from "@/app/lib/status-page-ui";

/**
 * Forbidden — 403 Access Denied page.
 *
 * Rendered by Next.js App Router when a page throws a forbidden() error,
 * or used directly by RouteGuard for role-based access control.
 * Gaya Ritma (src/app/lib/status-page-ui.ts).
 */
export default function Forbidden() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <div className={STATUS_PAGE.root}>
      <div className={STATUS_PAGE.card}>
        <p className={STATUS_PAGE.code} aria-hidden="true">
          403
        </p>
        <div className={STATUS_PAGE.iconDanger} aria-hidden="true">
          <ShieldOff />
        </div>
        <h1 className={STATUS_PAGE.title}>{t("err.forbidden.title")}</h1>
        <p className={STATUS_PAGE.desc}>{t("err.forbidden.desc")}</p>
        <div className={STATUS_PAGE.actions}>
          <button type="button" onClick={() => router.back()} className={STATUS_PAGE.secondary}>
            <ArrowLeft aria-hidden="true" />
            {t("err.forbidden.back")}
          </button>
          <Link href="/" className={STATUS_PAGE.primary}>
            <House aria-hidden="true" />
            {t("err.forbidden.home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

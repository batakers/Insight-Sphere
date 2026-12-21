"use client";

import { useEffect } from "react";
import Link from "next/link";
import { House, RefreshCcw, ShieldAlert } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { STATUS_PAGE } from "@/app/lib/status-page-ui";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/** Halaman error Next.js. Gaya Ritma (src/app/lib/status-page-ui.ts). */
export default function ErrorPage({ error, reset }: ErrorPageProps) {
  const { t } = useTranslation();
  useEffect(() => {
    console.error("[ErrorPage]", error);
  }, [error]);

  return (
    <div className={STATUS_PAGE.root}>
      <div className={STATUS_PAGE.card}>
        <div className={STATUS_PAGE.iconDanger} aria-hidden="true">
          <ShieldAlert />
        </div>
        <h1 className={STATUS_PAGE.title}>{t("err.error.title")}</h1>
        <p className={STATUS_PAGE.desc}>{t("err.error.desc")}</p>
        {error.digest && (
          <p className={STATUS_PAGE.digest}>
            {t("err.error.id")} {error.digest}
          </p>
        )}
        <div className={STATUS_PAGE.actions}>
          <Link href="/" className={STATUS_PAGE.secondary}>
            <House aria-hidden="true" />
            {t("err.error.home")}
          </Link>
          <button type="button" onClick={reset} className={STATUS_PAGE.primary}>
            <RefreshCcw aria-hidden="true" />
            {t("err.error.retry")}
          </button>
        </div>
      </div>
    </div>
  );
}

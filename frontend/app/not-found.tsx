"use client";

import Link from "next/link";
import { House, MapPin } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { STATUS_PAGE } from "@/app/lib/status-page-ui";

/** 404: alamat yang tidak ada. Gaya Ritma (src/app/lib/status-page-ui.ts). */
export default function NotFound() {
  const { t } = useTranslation();
  return (
    <div className={STATUS_PAGE.root}>
      <div className={STATUS_PAGE.card}>
        <p className={STATUS_PAGE.code} aria-hidden="true">
          404
        </p>
        <div className={STATUS_PAGE.icon} aria-hidden="true">
          <MapPin />
        </div>
        <h1 className={STATUS_PAGE.title}>{t("err.not_found.title")}</h1>
        <p className={STATUS_PAGE.desc}>{t("err.not_found.desc")}</p>
        <div className={STATUS_PAGE.actions}>
          <Button asChild size="lg">
            <Link href="/">
              <House aria-hidden="true" />
              {t("err.not_found.cta")}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

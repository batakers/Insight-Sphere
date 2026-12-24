"use client";

import { ListSkeleton } from "@/app/components/ListCard";
import { useTranslation } from "@/app/i18n";

export default function Loading() {
  const { t } = useTranslation();
  return <ListSkeleton label={t("common.loading")} />;
}

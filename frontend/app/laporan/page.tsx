"use client";

import dynamic from "next/dynamic";
import { LaporanSkeleton } from "@/app/components/laporan/LaporanSkeleton";
import { useTranslation } from "@/app/i18n";

function Loading() {
  const { t } = useTranslation();
  return <LaporanSkeleton label={t("common.loading")} />;
}

const LaporanPage = dynamic(() => import("@/app/components/pages/LaporanPage").then((m) => m.LaporanPage), {
  ssr: false,
  loading: Loading,
});

export default function Page() {
  return <LaporanPage />;
}

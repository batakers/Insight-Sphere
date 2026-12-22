"use client";

import { Plus } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import type { CabangSummary } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

interface CabangHeaderProps {
  summary: CabangSummary | null;
  factsPending: boolean;
  refreshing: boolean;
  onAdd: () => void;
}

/** "2 cabang aktif · 12 pegawai · 1 cabang nonaktif", and one button. */
export function CabangHeader({ summary, factsPending, refreshing, onAdd }: CabangHeaderProps) {
  const { t } = useTranslation();
  const facts = summary
    ? [
        t("cabang.facts.active", { count: formatNumber(summary.active) }),
        summary.staff != null ? t("cabang.facts.staff", { count: formatNumber(summary.staff) }) : null,
        summary.inactive > 0 ? t("cabang.facts.inactive", { count: formatNumber(summary.inactive) }) : null,
      ].filter((part): part is string => part != null)
    : [];

  return (
    <div className={CABANG.header}>
      <div className="min-w-0">
        <h1 className={CABANG.title}>{t("cabang.title")}</h1>
        {facts.length > 0 ? (
          <p className={CABANG.facts}>{facts.join(" · ")}</p>
        ) : factsPending ? (
          <span aria-hidden="true" className={cn(CABANG.skeletonBlock, "mt-2 h-4 w-56")} />
        ) : null}
      </div>
      <div className={CABANG.headerTools}>
        {refreshing ? (
          <span role="status" className={CABANG.refreshing}>
            <span aria-hidden="true" className={CABANG.refreshingDot} />
            {t("cabang.refreshing")}
          </span>
        ) : null}
        <button type="button" onClick={onAdd} className={CABANG.primaryButton}>
          <Plus className={SIZE.iconMd} aria-hidden="true" />
          {t("cabang.add")}
        </button>
      </div>
    </div>
  );
}

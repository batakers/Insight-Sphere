"use client";

import { Plus } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import type { CabangSummary } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";
import { RefreshingBadge } from "../Notes";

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
        <RevealTitle text={t("cabang.title")} className={CABANG.title} />
        {facts.length > 0 ? (
          <p className={CABANG.facts}>{facts.join(" · ")}</p>
        ) : factsPending ? (
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-56" />
        ) : null}
      </div>
      <div className={CABANG.headerTools}>
        {refreshing ? <RefreshingBadge /> : null}
        <Button onClick={onAdd}>
          <Plus aria-hidden="true" />
          {t("cabang.add")}
        </Button>
      </div>
    </div>
  );
}

"use client";

import { Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import type { CabangSummary } from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";
import { RefreshingBadge } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";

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
    <PageHead
      title={t("cabang.title")}
      facts={
        factsPending && facts.length === 0 ? (
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-56" />
        ) : (
          <PageFacts>{facts.join(" · ")}</PageFacts>
        )
      }
      marks={refreshing ? <RefreshingBadge /> : null}
    >
      <Button onClick={onAdd}>
        <Plus aria-hidden="true" />
        {t("cabang.add")}
      </Button>
    </PageHead>
  );
}

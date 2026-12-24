"use client";

import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { INVENTARIS, STATE_BADGE } from "@/app/lib/inventaris-ui";
import type { ProblemChip } from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

interface ProblemChipsProps {
  chips: ProblemChip[];
  /** Panel: "Kritis di Kelapa Gading". List (phone): "Kritis · Kelapa Gading". */
  variant: "panel" | "list";
}

/**
 * Problem branches per state, one chip per state (so at most three); more than
 * two branches read "N cabang". The state is always written out, never colour
 * only (SPEC 4.11).
 */
export function ProblemChips({ chips, variant }: ProblemChipsProps) {
  const { t } = useTranslation();
  if (chips.length === 0) return null;
  const key = variant === "panel" ? "inventaris.panel.chip" : "inventaris.list.chip";

  return (
    <span className={cn(INVENTARIS.chips, variant === "list" && "gap-1")}>
      {chips.map((chip) => (
        <Badge key={chip.state} variant={STATE_BADGE[chip.state]} className="font-normal whitespace-normal">
          {t(key, {
            state: t(`inventaris.state.${chip.state}`),
            branches:
              chip.branches.length <= 2
                ? chip.branches.join(", ")
                : t("inventaris.branches_many", { count: chip.branches.length }),
          })}
        </Badge>
      ))}
    </span>
  );
}

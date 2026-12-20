"use client";

import { useTranslation } from "@/app/i18n";
import { INVENTARIS, STATE_CHIP } from "@/app/lib/inventaris-ui";
import type { ProblemChip } from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

interface ProblemChipsProps {
  chips: ProblemChip[];
  /** Panel: "Kritis di Kelapa Gading". List (phone): "Kritis · Kelapa Gading". */
  variant: "panel" | "list";
  /** List rows show at most this many chips, then "+N lagi". */
  limit?: number;
}

/** Problem branches per state. The state is always written out, never colour only (SPEC 4.11). */
export function ProblemChips({ chips, variant, limit }: ProblemChipsProps) {
  const { t } = useTranslation();
  if (chips.length === 0) return null;
  const shown = limit != null ? chips.slice(0, limit) : chips;
  const hidden = chips.length - shown.length;
  const key = variant === "panel" ? "inventaris.panel.chip" : "inventaris.list.chip";

  return (
    <span className={cn(INVENTARIS.chips, variant === "list" && "gap-1")}>
      {shown.map((chip) => (
        <span key={chip.state} className={cn(INVENTARIS.stateChip, STATE_CHIP[chip.state])}>
          {t(key, {
            state: t(`inventaris.state.${chip.state}`),
            branches:
              chip.branches.length <= 2
                ? chip.branches.join(", ")
                : t("inventaris.branches_many", { count: chip.branches.length }),
          })}
        </span>
      ))}
      {hidden > 0 ? (
        <span className={cn(INVENTARIS.stateChip, "text-text-secondary")}>
          {t("inventaris.list.more", { count: hidden })}
        </span>
      ) : null}
    </span>
  );
}

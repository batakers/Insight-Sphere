import type { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import type { ShiftRow } from "@/app/lib/shift-kas-view";

export type Translate = ReturnType<typeof useTranslation>["t"];
export type Lang = ReturnType<typeof useTranslation>["lang"];

export function cashierLabel(t: Translate, row: Pick<ShiftRow, "cashier">): string {
  return row.cashier ?? t("shiftkas.cashier.unknown");
}

/** The branch name, or "Cabang 7" when the branch list does not have it. */
export function branchLabel(t: Translate, branch: { storeNbr: number; name: string | null }): string {
  return branch.name ?? t("shiftkas.branch.number", { nbr: branch.storeNbr });
}

/** "2026-12-17" → "17 Des". */
export function shortDate(day: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

/** "Buka", "Ditutup", or "Sudah dicek" once admin or owner looked at it. */
export function statusLabel(t: Translate, row: Pick<ShiftRow, "open" | "check">): string {
  if (row.open) return t("shiftkas.status.open");
  return row.check ? t("shiftkas.status.checked") : t("shiftkas.status.closed");
}

/**
 * "07.58–14.02", or "sejak 08.02" while the shift is open. A shift that began
 * or ended on another day than the one on screen says which day.
 */
export function shiftTimes(t: Translate, lang: Lang, row: ShiftRow, day: string): { time: string; dayNote: string | null } {
  const start = formatClock(row.startMinutes, lang);
  const time =
    row.endMinutes == null
      ? t("shiftkas.time.since", { start })
      : t("shiftkas.time.range", { start, end: formatClock(row.endMinutes, lang) });
  const notes = [
    row.startDay !== day ? t("shiftkas.time.started", { date: shortDate(row.startDay, lang) }) : null,
    row.endDay != null && row.endDay !== day ? t("shiftkas.time.ended", { date: shortDate(row.endDay, lang) }) : null,
  ].filter((note): note is string => note != null);
  return { time, dayNote: notes.length > 0 ? notes.join(", ") : null };
}

/** "Kurang Rp 45.000", "Lebih Rp 10.000", or "pas" for one count of the drawer. */
export function countLabel(t: Translate, difference: number): string {
  if (difference === 0) return t("shiftkas.difference.none");
  return t(difference < 0 ? "shiftkas.difference.short" : "shiftkas.difference.over", {
    amount: formatRupiah(Math.abs(difference)),
  });
}

/** "Kurang Rp 45.000", "Lebih Rp 10.000", or "Awalnya −Rp 20.000"; null when there is nothing to explain. */
export function differenceLabel(t: Translate, row: Pick<ShiftRow, "difference" | "before">): string | null {
  const { difference, before } = row;
  if (before != null) return t("shiftkas.difference.before", { amount: formatRupiah(before, { signed: true }) });
  return difference == null || difference === 0 ? null : countLabel(t, difference);
}

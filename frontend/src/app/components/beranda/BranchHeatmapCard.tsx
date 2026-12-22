"use client";

import { useTranslation } from "@/app/i18n";
import { BERANDA, HEAT_CHIP, HEAT_DOT, HEAT_TODAY } from "@/app/lib/beranda-ui";
import { formatDayLabel, type BerandaView, type HeatCell } from "@/app/lib/beranda-view";
import { formatPercentPoints, formatRupiah, formatRupiahJuta } from "@/app/lib/format";
import { cn } from "@/app/lib/utils";

interface BranchHeatmapCardProps {
  heatmap: BerandaView["heatmap"];
  lang: "ID" | "EN";
}

/**
 * "Cabang × 7 hari": revenue of each day against the usual at the same time
 * (SPEC 4.11). Tablet and desktop get the table; phones get one row per
 * branch with six tier squares and today's chip (papan Beranda HP).
 */
export function BranchHeatmapCard({ heatmap, lang }: BranchHeatmapCardProps) {
  const { t } = useTranslation();
  const past = heatmap.days.slice(0, -1);
  const rangeLabel =
    past.length > 0
      ? t("beranda.heat.days_range", {
          from: formatDayLabel(past[0].date, lang),
          to: formatDayLabel(past[past.length - 1].date, lang),
        })
      : "";

  /** Visible text and the screen-reader label of one cell. */
  const cellContent = (cell: HeatCell): { visible: string; label: string } => {
    const percent = formatPercentPoints(cell.percent ?? 0);
    if (cell.tier === "none") return { visible: "—", label: t("beranda.heat.no_data") };
    if (cell.tier === "muted") {
      if (cell.note === "history") return { visible: t("beranda.heat.new"), label: t("beranda.heat.sr_new") };
      if (cell.note === "noUsual") {
        // Sales while the usual is Rp 0: show the amount, grey, not judged.
        return {
          visible: formatRupiah(cell.revenue, { compact: true }),
          label: t("beranda.heat.sr_no_usual", { revenue: formatRupiahJuta(cell.revenue) }),
        };
      }
      return {
        visible: percent,
        label: t("beranda.heat.sr_small_base", { percent, usual: formatRupiahJuta(cell.usual ?? 0) }),
      };
    }
    if (cell.tier === "bad") return { visible: `▾${percent}`, label: t("beranda.heat.sr_bad", { percent }) };
    return { visible: percent, label: percent };
  };

  const cellTip = (cell: HeatCell) => {
    const revenue = formatRupiahJuta(cell.revenue);
    if (cell.note === "noUsual") return t("beranda.heat.cell_tip_no_usual", { revenue });
    if (cell.note === "smallBase") return t("beranda.heat.cell_tip_small", { revenue, usual: formatRupiahJuta(cell.usual ?? 0) });
    if (cell.usual != null) return t("beranda.heat.cell_tip", { revenue, usual: formatRupiahJuta(cell.usual) });
    if (cell.revenue > 0) return t("beranda.heat.cell_tip_new", { revenue });
    return t("beranda.heat.no_data");
  };

  const chip = (cell: HeatCell, extra?: string) => {
    const content = cellContent(cell);
    return (
      <span title={cellTip(cell)} className={cn(BERANDA.heatChip, HEAT_CHIP[cell.tier], cell.isToday && HEAT_TODAY, extra)}>
        <span aria-hidden="true">{content.visible}</span>
        <span className="sr-only">{content.label}</span>
      </span>
    );
  };

  const swatch = (className: string) => <span aria-hidden="true" className={cn("size-3.5 rounded-full", className)} />;

  const dot = (tier: HeatCell["tier"], className?: string, key?: string) => (
    <span key={key} aria-hidden="true" className={cn(BERANDA.heatDot, HEAT_DOT[tier], className)}>
      {tier === "bad" ? "▾" : null}
    </span>
  );

  // One branch (own, or chosen in the sidebar): its row is already the total, and "Semua cabang" would be wrong.
  const showTotal = heatmap.rows.length > 1;

  return (
    <section className={cn(BERANDA.card, BERANDA.cardPad)} aria-labelledby="beranda-heat-title">
      <div className={BERANDA.cardHead}>
        <div>
          <h2 id="beranda-heat-title" className={BERANDA.cardTitle}>
            <span aria-hidden="true" className={BERANDA.titleMark} />
            <span className="md:hidden">{t("beranda.heat.title_today")}</span>
            <span className="hidden md:inline">{t("beranda.heat.title")}</span>
          </h2>
          <p className={BERANDA.cardNote}>{t("beranda.heat.subtitle")}</p>
        </div>
        <div className={BERANDA.legend} aria-label={t("beranda.heat.legend")} role="group">
          <span className={BERANDA.legendItem}>
            {dot("ok", "md:hidden")}
            {swatch(cn(HEAT_CHIP.ok, "hidden md:block"))}
            {t("beranda.heat.legend_ok")}
          </span>
          <span className={BERANDA.legendItem}>
            {dot("warn", "md:hidden")}
            {swatch(cn(HEAT_CHIP.warn, "hidden md:block"))}
            {t("beranda.heat.legend_warn")}
          </span>
          <span className={BERANDA.legendItem}>
            {dot("bad", "md:hidden")}
            {swatch(cn(HEAT_CHIP.bad, "hidden md:block"))}
            <span aria-hidden="true" className="hidden md:inline">
              ▾
            </span>
            {t("beranda.heat.legend_bad")}
          </span>
          <span className={cn(BERANDA.legendItem, "hidden md:flex")}>
            {swatch(HEAT_TODAY)}
            {t("beranda.heat.legend_today")}
          </span>
          {rangeLabel ? <span className="md:hidden">{rangeLabel}</span> : null}
        </div>
      </div>

      {/* Tablet and desktop: branch × 7 days table. */}
      <div className="mt-3 hidden overflow-x-auto md:block">
        <table className={BERANDA.heatTable}>
          <thead>
            <tr>
              <th scope="col" className={cn(BERANDA.heatTh, "w-[20%] text-left font-medium")}>
                {t("beranda.heat.col_branch")}
              </th>
              {heatmap.days.map((day) => (
                <th key={day.date} scope="col" className={cn(BERANDA.heatTh, day.isToday ? "w-[11%]" : "w-[9%]")}>
                  {day.isToday ? (
                    <span className={BERANDA.heatTodayPill}>{t("beranda.heat.col_today")}</span>
                  ) : (
                    formatDayLabel(day.date, lang)
                  )}
                </th>
              ))}
              <th scope="col" className={cn(BERANDA.heatTh, "w-[15%] text-right font-medium")}>
                {t("beranda.heat.col_revenue")}
              </th>
            </tr>
          </thead>
          <tbody>
            {heatmap.rows.map((row) => (
              <tr key={row.storeNbr}>
                <th scope="row" className={cn(BERANDA.heatCell, "text-left text-small font-medium")}>
                  {row.name}
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.date} className={BERANDA.heatCell}>
                    {chip(cell)}
                  </td>
                ))}
                <td className={cn(BERANDA.heatCell, "text-right tabular-nums")}>{formatRupiahJuta(row.todayRevenue)}</td>
              </tr>
            ))}
          </tbody>
          {showTotal ? (
            <tfoot>
              <tr>
                <th scope="row" className="pt-2.5 pl-1 text-left text-small font-medium">
                  {t("beranda.heat.total")}
                </th>
                <td colSpan={heatmap.days.length} />
                <td className="pt-2.5 pr-1 text-right font-medium tabular-nums">{formatRupiahJuta(heatmap.total)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {/* Phone: six tier squares and today's chip per branch. */}
      <ul className="mt-1.5 md:hidden">
        {heatmap.rows.map((row) => {
          const days = row.cells.slice(0, -1);
          const today = row.cells[row.cells.length - 1];
          const values = days.map((cell) => `${formatDayLabel(cell.date, lang)} ${cellContent(cell).label}`).join(", ");
          return (
            <li key={row.storeNbr} className="flex min-h-11 items-center gap-2.5 border-b border-border-divider py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-body font-medium">{row.name}</span>
              <span role="img" aria-label={t("beranda.heat.dots_label", { values })} className="flex gap-1">
                {days.map((cell) => dot(cell.tier, undefined, cell.date))}
              </span>
              {today ? chip(today, "inline-block min-w-12 px-2") : null}
            </li>
          );
        })}
      </ul>
      {showTotal ? (
        <div className="flex justify-between border-t border-border-divider pt-3 text-body font-medium md:hidden">
          <span>{t("beranda.heat.total")}</span>
          <span className="tabular-nums">{formatRupiahJuta(heatmap.total)}</span>
        </div>
      ) : null}
    </section>
  );
}

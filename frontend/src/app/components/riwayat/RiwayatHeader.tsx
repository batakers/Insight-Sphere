"use client";

import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah, formatRupiahJuta } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import type { RiwayatSummary } from "@/app/lib/riwayat-view";

interface RiwayatHeaderProps {
  /** The WIB day on screen (YYYY-MM-DD). */
  day: string;
  /** null while loading or without data: never zeros. */
  summary: RiwayatSummary | null;
  /** Only the signed-in cashier's own sales. */
  mine: boolean;
  /** Not every sale of the day was loaded: no sums, because they would be too low. */
  partial: boolean;
  showDemoChip: boolean;
  refreshing: boolean;
}

/** Title and one facts line: "Jumat, 18 Des · 1.284 transaksi di 10 cabang · omzet Rp 18,42 jt" (board). */
export function RiwayatHeader({ day, summary, mine, partial, showDemoChip, refreshing }: RiwayatHeaderProps) {
  const { t, lang } = useTranslation();

  const facts = [formatFactsDate(`${day}T12:00:00+07:00`, lang)];
  if (summary && summary.count > 0 && !partial) {
    const one = summary.count === 1;
    const count = { count: formatNumber(summary.count) };
    if (mine) {
      facts.push(t(one ? "riwayat.facts.mine_one" : "riwayat.facts.mine", count));
    } else {
      const branches = t(summary.branches === 1 ? "riwayat.facts.branches_one" : "riwayat.facts.branches", {
        count: formatNumber(summary.branches),
      });
      facts.push(`${t(one ? "riwayat.facts.count_one" : "riwayat.facts.count", count)} ${branches}`);
    }
    facts.push(t("riwayat.facts.revenue", { amount: formatRupiahJuta(summary.revenue) }));
    if (summary.discount > 0) {
      facts.push(t("riwayat.facts.discount", { amount: formatRupiah(summary.discount) }));
    }
  }

  return (
    <div className={RIWAYAT.header}>
      <div className="min-w-0">
        <h1 className={RIWAYAT.title}>{t("riwayat.title")}</h1>
        <p className={RIWAYAT.facts}>{facts.join(" · ")}</p>
      </div>
      <div className={RIWAYAT.headerTools}>
        {refreshing ? (
          <span role="status" className={RIWAYAT.refreshing}>
            <span aria-hidden="true" className={RIWAYAT.refreshingDot} />
            {t("riwayat.refreshing")}
          </span>
        ) : null}
        {showDemoChip ? <span className={RIWAYAT.chip}>{t("riwayat.demo_chip")}</span> : null}
      </div>
    </div>
  );
}

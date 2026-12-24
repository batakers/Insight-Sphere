"use client";

import { Undo2 } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah, formatRupiahJuta } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import type { RiwayatSummary } from "@/app/lib/riwayat-view";
import { RefreshingBadge } from "../Notes";
import { PageFacts } from "../PageFacts";

interface RiwayatHeaderProps {
  /** The WIB day on screen (YYYY-MM-DD). */
  day: string;
  /** null while loading or without data: never zeros. */
  summary: RiwayatSummary | null;
  /** The numbers of the day are on their way. */
  pending: boolean;
  /** Only the signed-in cashier's own sales. */
  mine: boolean;
  /** "Shift Ayu · 22 Des" while the page shows one shift; null for a day. */
  shift: string | null;
  showDemoChip: boolean;
  refreshing: boolean;
  /** Opens the refund dialog at the receipt number; null in demo mode. */
  onRefund: (() => void) | null;
}

/** Title and one facts line: "Jumat, 18 Des · 1.284 transaksi di 10 cabang · omzet Rp 18,42 jt" (board). */
export function RiwayatHeader({ day, summary, pending, mine, shift, showDemoChip, refreshing, onRefund }: RiwayatHeaderProps) {
  const { t, lang } = useTranslation();

  const facts = [shift ?? formatFactsDate(`${day}T12:00:00+07:00`, lang)];
  if (summary && summary.count > 0) {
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
  // Also on a day without sales: the goods may have been bought earlier.
  if (summary && summary.refund > 0) {
    facts.push(t("riwayat.facts.refund", { amount: formatRupiah(summary.refund) }));
  }

  const count = { count: 24 };
  const sample = [
    mine ? t("riwayat.facts.mine", count) : `${t("riwayat.facts.count", count)} ${t("riwayat.facts.branches", { count: 3 })}`,
    t("riwayat.facts.revenue", { amount: formatRupiahJuta(1_240_000) }),
  ].join(" · ");

  return (
    <div className={RIWAYAT.header}>
      <div className="min-w-0">
        <RevealTitle text={t("riwayat.title")} className={RIWAYAT.title} />
        <PageFacts sample={pending ? sample : null}>{facts.join(" · ")}</PageFacts>
      </div>
      <div className={RIWAYAT.headerTools}>
        {refreshing ? <RefreshingBadge /> : null}
        {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("riwayat.demo_chip")}</Badge> : null}
        {onRefund ? (
          <Button variant="outline" onClick={onRefund}>
            <Undo2 aria-hidden="true" />
            {t("riwayat.refund")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

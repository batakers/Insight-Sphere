"use client";

import { Undo2 } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { formatFactsDate } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah, formatRupiahJuta } from "@/app/lib/format";
import type { RiwayatSummary } from "@/app/lib/riwayat-view";
import { RefreshingBadge } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";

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
    if (summary.revenue === null) facts.push(t("riwayat.facts.hidden"));
    else facts.push(t("riwayat.facts.revenue", { amount: formatRupiahJuta(summary.revenue) }));
    if (summary.discount) {
      facts.push(t("riwayat.facts.discount", { amount: formatRupiah(summary.discount) }));
    }
  }
  // Also on a day without sales: the goods may have been bought earlier.
  if (summary?.refund) {
    facts.push(t("riwayat.facts.refund", { amount: formatRupiah(summary.refund) }));
  }

  const count = { count: 24 };
  const sample = [
    mine ? t("riwayat.facts.mine", count) : `${t("riwayat.facts.count", count)} ${t("riwayat.facts.branches", { count: 3 })}`,
    t("riwayat.facts.revenue", { amount: formatRupiahJuta(1_240_000) }),
  ].join(" · ");

  return (
    <PageHead
      title={t("riwayat.title")}
      facts={<PageFacts sample={pending ? sample : null}>{facts.join(" · ")}</PageFacts>}
      marks={
        refreshing || showDemoChip ? (
          <>
            {refreshing ? <RefreshingBadge /> : null}
            {showDemoChip ? <Badge className="px-3 py-1.5 text-text-primary">{t("riwayat.demo_chip")}</Badge> : null}
          </>
        ) : null
      }
      more={onRefund ? [{ label: t("riwayat.refund"), icon: Undo2, onSelect: onRefund }] : undefined}
    />
  );
}

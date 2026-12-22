"use client";

import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { PenggunaSummary } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";
import { ViewAsMenu } from "./ViewAsMenu";

interface PenggunaHeaderProps {
  /** null while loading or without data: never zeros. */
  summary: PenggunaSummary | null;
  /** The list stopped at the request limit: the line says how many are shown. */
  truncatedAt: number | null;
  /** The first answer is still coming: a grey block stands in for the facts line. */
  factsPending: boolean;
  showDemoChip: boolean;
  refreshing: boolean;
}

type Translate = ReturnType<typeof useTranslation>["t"];

function roleFact(t: Translate, role: string, count: number): string {
  const value = { count: formatNumber(count) };
  if (role === "inventory_manager") {
    return t(count === 1 ? "pengguna.facts.managers_one" : "pengguna.facts.managers", value);
  }
  return t(count === 1 ? "pengguna.facts.cashiers_one" : "pengguna.facts.cashiers", value);
}

/**
 * Title and one facts line: "36 akun aktif · 6 manajer stok, 28 kasir"
 * (board). On the right, "Lihat sebagai" (Mode Cermin). "Undang pegawai"
 * and the waiting invites in the facts line wait for the invite API
 * (backend PR 4).
 */
export function PenggunaHeader({ summary, truncatedAt, factsPending, showDemoChip, refreshing }: PenggunaHeaderProps) {
  const { t } = useTranslation();

  const facts: string[] = [];
  if (summary) {
    facts.push(
      t(summary.active === 1 ? "pengguna.facts.active_one" : "pengguna.facts.active", {
        count: formatNumber(summary.active),
      }),
    );
    if (summary.roles.length > 0) {
      facts.push(summary.roles.map((part) => roleFact(t, part.role, part.count)).join(", "));
    }
    if (truncatedAt != null) facts.push(t("pengguna.facts.truncated", { count: formatNumber(truncatedAt) }));
  }

  return (
    <div className={PENGGUNA.header}>
      <div className="min-w-0">
        <h1 className={PENGGUNA.title}>{t("pengguna.title")}</h1>
        {facts.length > 0 ? (
          <p className={PENGGUNA.facts}>{facts.join(" · ")}</p>
        ) : factsPending ? (
          <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "mt-2 h-4 w-56")} />
        ) : null}
      </div>
      <div className={PENGGUNA.headerTools}>
        {refreshing ? (
          <span role="status" className={PENGGUNA.refreshing}>
            <span aria-hidden="true" className={PENGGUNA.refreshingDot} />
            {t("pengguna.refreshing")}
          </span>
        ) : null}
        {showDemoChip ? <span className={PENGGUNA.chip}>{t("pengguna.demo_chip")}</span> : null}
        <ViewAsMenu />
      </div>
    </div>
  );
}

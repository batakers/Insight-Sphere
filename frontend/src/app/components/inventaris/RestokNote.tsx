"use client";

import Link from "next/link";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import type { RestockItem } from "@/app/lib/restock-client";

/** "Saran restok" of one product: how much to buy per branch. Nothing while the stock is enough. */
export function RestokNote({ advice, titleId }: { advice: readonly RestockItem[]; titleId: string }) {
  const { t } = useTranslation();
  if (advice.length === 0) return null;
  return (
    <section aria-labelledby={`${titleId}-restok`} className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h3 id={`${titleId}-restok`} className={`${INVENTARIS.sectionLabel} m-0 font-normal`}>
          {t("restok.title")}
        </h3>
        <Link href="/saran-restok" className="text-small text-text-primary underline underline-offset-3">
          {t("restok.note.open")}
        </Link>
      </div>
      <ul className={INVENTARIS.branchList}>
        {advice.map((item) => (
          <li key={item.store_nbr} className={INVENTARIS.branchRow}>
            <span className={INVENTARIS.branchName}>{item.branch_name}</span>
            <span className="shrink-0 text-right text-body tabular-nums">
              <span className="block font-medium">
                {t("restok.list.buy", { amount: `${formatNumber(item.quantity)} ${item.unit}` })}
              </span>
              {item.cost === null ? null : (
                <span className="block text-caption text-text-secondary">{formatRupiah(item.cost)}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

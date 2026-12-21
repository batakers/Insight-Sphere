"use client";

import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";

interface InventarisPagerProps {
  from: number;
  to: number;
  total: number;
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}

/** "1–20 dari 186" with Sebelumnya / Berikutnya (44 px). */
export function InventarisPager({ from, to, total, page, pageCount, onPage }: InventarisPagerProps) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("inventaris.page.label")} className={INVENTARIS.pager}>
      <span className={INVENTARIS.pagerFacts}>
        {t("inventaris.page.range", { from: formatNumber(from), to: formatNumber(to), total: formatNumber(total) })}
      </span>
      {pageCount > 1 ? (
        <span className={INVENTARIS.pagerButtons}>
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={INVENTARIS.outlineButton}>
            {t("inventaris.page.prev")}
          </button>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => onPage(page + 1)}
            className={INVENTARIS.outlineButton}
          >
            {t("inventaris.page.next")}
          </button>
        </span>
      ) : null}
    </nav>
  );
}

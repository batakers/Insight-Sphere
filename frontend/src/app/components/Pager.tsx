"use client";

import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";

/** One page of a list, as `paginate` cuts it. */
export interface PageSlice {
  from: number;
  to: number;
  total: number;
  page: number;
  pageCount: number;
}

interface PagerProps {
  /** Name of the page list for the screen reader. */
  label: string;
  slice: PageSlice;
  onPage: (page: number) => void;
}

/** "1–8 dari 41" with Sebelumnya and Berikutnya. */
export function Pager({ label, slice: { from, to, total, page, pageCount }, onPage }: PagerProps) {
  const { t } = useTranslation();
  return (
    <nav aria-label={label} className="mt-2.5 flex flex-wrap items-center justify-between gap-3 px-1">
      {/* A filter that leaves fewer rows, or another page, is heard too. */}
      <span role="status" className="text-small text-text-secondary tabular-nums">
        {t("common.page.range", { from: formatNumber(from), to: formatNumber(to), total: formatNumber(total) })}
      </span>
      {pageCount > 1 ? (
        <span className="flex gap-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            {t("common.page.prev")}
          </Button>
          <Button variant="outline" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
            {t("common.page.next")}
          </Button>
        </span>
      ) : null}
    </nav>
  );
}

"use client";

import { Download, Loader2 } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { RESTOK } from "@/app/lib/restok-ui";

interface RestokBasketProps {
  count: number;
  amount: number;
  state: "idle" | "busy" | "failed";
  onDownload: () => void;
  onClear: () => void;
}

/** What is chosen so far, and the file for the supplier. It stays in view while the list scrolls. */
export function RestokBasket({ count, amount, state, onDownload, onClear }: RestokBasketProps) {
  const { t } = useTranslation();
  return (
    <section aria-label={t("restok.basket.label")} className={RESTOK.basket}>
      <p role="status" className={RESTOK.basketFacts}>
        {t("restok.basket.chosen", { count: formatNumber(count), amount: formatRupiah(amount) })}
        {state === "failed" ? <span className={RESTOK.basketError}>{t("restok.basket.failed")}</span> : null}
      </p>
      <button type="button" onClick={onClear} className={RESTOK.outlineButton}>
        {t("restok.basket.clear")}
      </button>
      <button type="button" onClick={onDownload} disabled={state === "busy"} className={RESTOK.basketButton}>
        {state === "busy" ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Download className="size-4" aria-hidden="true" />
        )}
        {t("restok.basket.download")}
      </button>
    </section>
  );
}

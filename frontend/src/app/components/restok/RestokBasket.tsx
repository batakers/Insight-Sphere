"use client";

import { Download, Loader2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { cn } from "@/app/lib/utils";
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
    <section
      aria-label={t("restok.basket.label")}
      className={cn(RESTOK.basket, "animate-in fade-in slide-in-from-bottom-4 duration-320 ease-out")}
    >
      <p role="status" className={RESTOK.basketFacts}>
        {t("restok.basket.chosen", { count: formatNumber(count), amount: formatRupiah(amount) })}
        {state === "failed" ? <span className={RESTOK.basketError}>{t("restok.basket.failed")}</span> : null}
      </p>
      <Button variant="outline" onClick={onClear}>
        {t("restok.basket.clear")}
      </Button>
      <Button size="lg" onClick={onDownload} disabled={state === "busy"}>
        {state === "busy" ? (
          <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Download aria-hidden="true" />
        )}
        {t("restok.basket.download")}
      </Button>
    </section>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "@/app/i18n";
import type { PublicReceipt } from "@/app/lib/receipt-share";
import { STRUK } from "@/app/lib/struk-ui";
import { DigitalReceipt } from "./DigitalReceipt";

/** null: kodenya salah atau sudah lewat 30 hari. */
async function fetchReceipt(code: string): Promise<PublicReceipt | null> {
  const response = await fetch(`/api/receipts/${encodeURIComponent(code)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Receipt request failed: ${response.status}`);
  return (await response.json()) as PublicReceipt;
}

export function DigitalReceiptPage({ code }: { code: string }) {
  const { t } = useTranslation();
  const receipt = useQuery({ queryKey: ["receipt", code], queryFn: () => fetchReceipt(code), staleTime: Infinity });

  if (receipt.data !== undefined) return <DigitalReceipt receipt={receipt.data} />;
  return (
    <main className={STRUK.page}>
      <div className={STRUK.paper}>
        {receipt.isError ? (
          <div role="alert" className="flex flex-col items-center gap-3">
            <p className={STRUK.center}>{t("struk.load_error")}</p>
            <button
              type="button"
              onClick={() => void receipt.refetch()}
              disabled={receipt.isFetching}
              className={STRUK.retry}
            >
              {t("struk.retry")}
            </button>
          </div>
        ) : (
          <p role="status" className={STRUK.center}>
            {t("struk.loading")}
          </p>
        )}
      </div>
    </main>
  );
}

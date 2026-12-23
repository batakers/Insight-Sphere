"use client";

import { useWhatsappState } from "@/app/hooks/useQueue";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { PENGATURAN } from "@/app/lib/pengaturan-ui";

/**
 * Tab WhatsApp di Pengaturan (SPEC 4.8): apakah pesan antrian terkirim
 * otomatis, dan teks yang diterima pelanggan. Tokennya hanya ada di server.
 */
export function WhatsappPanel() {
  const { t } = useTranslation();
  const { data, isError, isFetching, refetch } = useWhatsappState();

  if (!data) {
    return (
      <div className={PENGATURAN.message}>
        <p role={isError ? "alert" : "status"} className="m-0">
          {t(isError ? "wa.load_error" : "wa.loading")}
        </p>
        {isError ? (
          <button type="button" onClick={() => void refetch()} disabled={isFetching} className={PENGATURAN.retry}>
            {t("wa.retry")}
          </button>
        ) : null}
      </div>
    );
  }
  const facts = [
    { label: t("wa.state"), value: t(data.enabled ? "wa.on" : "wa.off") },
    { label: t("wa.sent"), value: formatNumber(data.sent) },
    { label: t("wa.failed"), value: formatNumber(data.failed) },
    ...(data.last_failure ? [{ label: t("wa.last_failure"), value: data.last_failure }] : []),
  ];
  return (
    <div className="flex max-w-2xl flex-col gap-5 p-4 md:p-6">
      <p className="m-0 text-body text-text-secondary">{t(data.enabled ? "wa.on_help" : "wa.off_help")}</p>
      <dl className="m-0">
        {facts.map((fact) => (
          <div key={fact.label} className={PENGATURAN.fixedRow}>
            <dt className="text-text-secondary">{fact.label}</dt>
            <dd className="m-0 text-right font-medium">{fact.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-body font-medium">{t("wa.examples")}</h3>
        {data.examples.map((example) => (
          <p key={example} className={PENGATURAN.example}>
            {example}
          </p>
        ))}
        <p className={PENGATURAN.toggleHelp}>{t("wa.examples_help")}</p>
      </div>
    </div>
  );
}

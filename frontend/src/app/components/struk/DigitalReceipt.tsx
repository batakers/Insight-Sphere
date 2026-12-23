"use client";

import { RitmaLogo } from "@/app/components/RitmaLogo";
import { useTranslation } from "@/app/i18n";
import { formatDue } from "@/app/lib/antrian-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import type { PublicReceipt } from "@/app/lib/receipt-share";
import { STRUK } from "@/app/lib/struk-ui";

/** Tanggal "2026-12-23" tanpa pergeseran zona waktu. */
function longDate(date: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** Struk untuk pembeli. Null: kodenya salah atau sudah lewat 30 hari. */
export function DigitalReceipt({ receipt }: { receipt: PublicReceipt | null }) {
  const { t, lang } = useTranslation();

  if (!receipt) {
    return (
      <main className={STRUK.page}>
        <div className={STRUK.paper}>
          <h1 className={STRUK.store}>{t("struk.missing_title")}</h1>
          <p className={STRUK.center}>{t("struk.missing_text")}</p>
        </div>
      </main>
    );
  }

  const reduced = receipt.promo_amount > 0 || receipt.order_discount_amount > 0;
  const subtotal = receipt.total_amount + receipt.promo_amount + receipt.order_discount_amount;
  const percent = (pct: number) => pct.toLocaleString(lang === "ID" ? "id-ID" : "en-US", { maximumFractionDigits: 2 });
  const recordedAt = Date.parse(`${receipt.date}T${receipt.time}+07:00`);
  const cash = receipt.payment_method === "CASH";
  const row = (label: string, value: string, className: string = STRUK.row) => (
    <div className={className}>
      <dt>{label}</dt>
      <dd className={STRUK.value}>{value}</dd>
    </div>
  );

  return (
    <main className={STRUK.page}>
      <article className={STRUK.paper} aria-label={t("struk.title")}>
        <header className={STRUK.header}>
          <h1 className={STRUK.store}>{receipt.store_name || t("struk.title")}</h1>
          {receipt.branch_name ? <p className={STRUK.center}>{receipt.branch_name}</p> : null}
          <p className={STRUK.center}>
            {longDate(receipt.date, lang)} {receipt.time.slice(0, 5).replace(":", lang === "ID" ? "." : ":")}
            {receipt.cashier_name ? ` · ${receipt.cashier_name}` : ""}
          </p>
          <p className={`${STRUK.center} font-mono`}>{t("struk.number", { number: receipt.number })}</p>
        </header>

        {receipt.queue ? (
          <p className={STRUK.queue}>
            <strong className={STRUK.queueCode}>{receipt.queue.code}</strong>
            {t("struk.queue_due", { time: formatDue(receipt.queue.due_at, recordedAt, lang) })}
          </p>
        ) : null}

        <ul className={STRUK.lines}>
          {receipt.lines.map((line, index) => (
            <li key={`${line.name}-${index}`}>
              <span className={STRUK.lineName}>{line.name}</span>
              <span className={STRUK.row}>
                <span className={STRUK.muted}>
                  {t("struk.line", { count: formatNumber(line.quantity), unit: line.unit, price: formatRupiah(line.price) })}
                </span>
                <span className={STRUK.value}>{formatRupiah(line.amount)}</span>
              </span>
              {line.discount_amount > 0 ? (
                <span className={STRUK.row}>
                  <span className={STRUK.muted}>{t("struk.discount", { pct: percent(line.discount_pct) })}</span>
                  <span className={STRUK.value}>{formatRupiah(-line.discount_amount)}</span>
                </span>
              ) : null}
            </li>
          ))}
        </ul>

        <dl className={STRUK.sums}>
          {reduced ? row(t("struk.subtotal"), formatRupiah(subtotal)) : null}
          {receipt.promo_amount > 0 ? row(t("struk.promo"), formatRupiah(-receipt.promo_amount)) : null}
          {receipt.order_discount_amount > 0
            ? row(
                t("struk.discount", { pct: percent(receipt.order_discount_pct) }),
                formatRupiah(-receipt.order_discount_amount),
              )
            : null}
          {row(t("struk.total"), formatRupiah(receipt.total_amount), STRUK.total)}
          {row(
            cash ? t("struk.cash") : receipt.payment_method,
            receipt.cash_received === null ? t("struk.paid") : formatRupiah(receipt.cash_received),
          )}
          {receipt.change_amount !== null && receipt.change_amount >= 0
            ? row(t("struk.change"), formatRupiah(receipt.change_amount))
            : null}
        </dl>

        <footer className={STRUK.footer}>
          {receipt.thanks ? <p className={STRUK.center}>{receipt.thanks}</p> : null}
          <p className={STRUK.muted}>{t("struk.valid_until", { date: longDate(receipt.valid_until, lang) })}</p>
          <p className={STRUK.madeWith}>
            {t("struk.made_with")} <RitmaLogo className={STRUK.logo} />
          </p>
        </footer>
      </article>
    </main>
  );
}

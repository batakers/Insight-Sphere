"use client";

import Link from "next/link";
import { Dialog } from "radix-ui";
import { ArrowLeftRight, X } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import type { RestockItem } from "@/app/lib/restock-client";
import { RESTOK } from "@/app/lib/restok-ui";
import { runsOut, transferAmount, transferHref, weekBars } from "@/app/lib/restok-view";
import { SIZE } from "@/app/lib/spacing";
import { RestokBuy } from "./RestokBuy";

interface RestokDetailProps {
  /** The advice of the server, for the sum. */
  advised: RestockItem;
  /** The same item with the amount the user wants. */
  item: RestockItem;
  onQuantity: (quantity: number) => void;
  chosen: boolean;
  onChoose: (chosen: boolean) => void;
  /** First day of the four weeks. */
  dateFrom: string;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
}

/** Why this much: the sales per week, the sum in words, and what it costs. */
export function RestokDetail({
  advised,
  item,
  onQuantity,
  chosen,
  onChoose,
  dateFrom,
  onClose,
  inDialog,
  titleId,
}: RestokDetailProps) {
  const { t, lang } = useTranslation();
  const amount = (count: number) => `${formatNumber(count)} ${item.unit}`;
  const left = runsOut(item);
  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={RESTOK.panelTitle}>
      {item.name}
    </h2>
  );

  return (
    <>
      <div className={RESTOK.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={RESTOK.panelMeta}>
            {item.branch_name} · {item.sku}
          </p>
          <p className="mt-1.5 mb-0">
            <span className={RESTOK.state[item.state]}>{t(`restok.state.${item.state}`)}</span>
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("restok.close")} className={RESTOK.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      <dl className={RESTOK.facts3}>
        {[
          [t("restok.fact.stock"), amount(item.current_stock)],
          [t("restok.fact.min"), amount(item.min_stock)],
          [t("restok.fact.left"), t(left.key, left.params)],
        ].map(([label, value]) => (
          <div key={label} className={RESTOK.fact}>
            <dt className={RESTOK.factLabel}>{label}</dt>
            <dd className={RESTOK.factValue}>{value}</dd>
          </div>
        ))}
      </dl>

      <div className={RESTOK.box}>
        <h3 className={RESTOK.boxTitle}>{t("restok.weeks", { average: formatNumber(item.weekly_average) })}</h3>
        <ol className={RESTOK.bars}>
          {weekBars(item.weeks, dateFrom, lang).map((bar) => (
            <li key={bar.label} className={RESTOK.barColumn}>
              <span className={RESTOK.barSold}>{formatNumber(bar.sold)}</span>
              <span aria-hidden="true" className={RESTOK.barTrack}>
                <span
                  className={bar.percent === 0 ? RESTOK.barEmpty : RESTOK.bar}
                  style={{ height: `${bar.percent}%` }}
                />
              </span>
              <span>{bar.label}</span>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h3 className={RESTOK.boxTitle}>{t("restok.sum")}</h3>
        <p className={RESTOK.sum}>
          {t("restok.sum.line", {
            sold: formatNumber(item.two_weeks),
            min: formatNumber(item.min_stock),
            stock: formatNumber(item.current_stock),
            needed: formatNumber(item.needed),
          })}
        </p>
        {item.pack_size !== null && item.pack_size > 1 ? (
          <p className={RESTOK.sum}>
            {t("restok.sum.pack", {
              pack: amount(item.pack_size),
              packs: formatNumber(advised.quantity / item.pack_size),
              amount: amount(advised.quantity),
            })}
          </p>
        ) : null}
      </div>

      <RestokBuy item={item} onQuantity={onQuantity} chosen={chosen} onChoose={onChoose} />

      <dl className="m-0 flex flex-col">
        <div className={RESTOK.priceRow}>
          <dt className="shrink-0 text-text-secondary">{t("restok.fact.cost")}</dt>
          <dd className={item.cost === null ? RESTOK.priceValue : RESTOK.total}>
            {item.cost === null ? t("restok.fact.no_cost") : formatRupiah(item.cost)}
          </dd>
        </div>
        {item.supplier ? (
          <div className={RESTOK.priceRow}>
            <dt className="shrink-0 text-text-secondary">{t("restok.fact.supplier")}</dt>
            <dd className={RESTOK.priceValue}>{item.supplier}</dd>
          </div>
        ) : null}
      </dl>

      {item.other_branches.length > 0 ? (
        <section aria-labelledby={`${titleId}-transfer`}>
          <h3 id={`${titleId}-transfer`} className={RESTOK.boxTitle}>
            {t("restok.transfer.title")}
          </h3>
          <ul className={RESTOK.list}>
            {item.other_branches.map((branch) => (
              <li key={branch.store_nbr} className={RESTOK.transferRow}>
                <span className="min-w-0 text-body">
                  {branch.name}
                  <span className={RESTOK.meta}>
                    {t("restok.transfer.stock", { stock: amount(branch.current_stock), spare: amount(branch.spare) })}
                  </span>
                </span>
                <Link href={transferHref(item, branch)} className={RESTOK.outlineButton}>
                  <ArrowLeftRight className="size-4" aria-hidden="true" />
                  {t("restok.transfer.send", { amount: amount(transferAmount(item, branch)) })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

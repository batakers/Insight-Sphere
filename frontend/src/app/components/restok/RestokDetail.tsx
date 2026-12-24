"use client";

import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { WindowBars } from "@/app/components/ui/window-bars";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import type { RestockItem } from "@/app/lib/restock-client";
import { RESTOK } from "@/app/lib/restok-ui";
import { runsOut, transferAmount, transferHref, weekBars } from "@/app/lib/restok-view";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { RestokBuy } from "./RestokBuy";
import { StateBadge } from "./RestokRows";

interface RestokDetailProps extends PanelFrame {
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
  return (
    <>
      <PanelHead title={item.name} onClose={onClose} inDialog={inDialog} titleId={titleId}>
        <PanelMeta>
          {item.branch_name} · {item.sku}
        </PanelMeta>
        <StateBadge state={item.state} />
      </PanelHead>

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
        <WindowBars
          bars={weekBars(item.weeks, dateFrom, lang).map(({ label, sold, percent }) => ({
            label,
            value: formatNumber(sold),
            percent,
          }))}
        />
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
                <Button asChild variant="outline">
                  <Link href={transferHref(item, branch)}>
                    <ArrowLeftRight aria-hidden="true" />
                    {t("restok.transfer.send", { amount: amount(transferAmount(item, branch)) })}
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

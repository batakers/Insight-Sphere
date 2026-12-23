"use client";

import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import type { RestockItem } from "@/app/lib/restock-client";
import { RESTOK } from "@/app/lib/restok-ui";
import { restokKey, runsOut } from "@/app/lib/restok-view";
import { cn } from "@/app/lib/utils";

interface RestokRowsProps {
  items: readonly RestockItem[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** Keys of the items on the shopping list. */
  chosen: ReadonlySet<string>;
  onChoose: (keys: string[], chosen: boolean) => void;
  /** False while the page shows one branch. */
  showBranch: boolean;
}

/** Table from 768 px, one list row per item on phones; the most urgent first, in the order of the server. */
export function RestokRows({ items, selectedKey, onSelect, chosen, onChoose, showBranch }: RestokRowsProps) {
  const { t } = useTranslation();
  const amount = (item: RestockItem) => `${formatNumber(item.quantity)} ${item.unit}`;
  const left = (item: RestockItem) => {
    const { key, params } = runsOut(item);
    return t(key, params);
  };

  const pageKeys = items.map(restokKey);
  const wholePage = pageKeys.every((key) => chosen.has(key));
  const choose = (item: RestockItem) => (
    <input
      type="checkbox"
      checked={chosen.has(restokKey(item))}
      onChange={(event) => onChoose([restokKey(item)], event.target.checked)}
      aria-label={t("restok.choose", { name: item.name, branch: item.branch_name })}
      className={RESTOK.checkbox}
    />
  );

  return (
    <>
      <div className={cn(RESTOK.scroller, "hidden md:block")}>
        <table className={RESTOK.table}>
          <thead>
            <tr>
              <th scope="col" className={cn(RESTOK.th, RESTOK.choose)}>
                <input
                  type="checkbox"
                  checked={wholePage}
                  onChange={(event) => onChoose(pageKeys, event.target.checked)}
                  aria-label={t("restok.choose_page")}
                  className={RESTOK.checkbox}
                />
              </th>
              <th scope="col" className={RESTOK.th}>{t("restok.col.item")}</th>
              {showBranch ? <th scope="col" className={RESTOK.th}>{t("restok.col.branch")}</th> : null}
              <th scope="col" className={cn(RESTOK.th, RESTOK.thEnd)}>{t("restok.col.stock")}</th>
              <th scope="col" className={cn(RESTOK.th, RESTOK.thEnd)}>{t("restok.col.weekly")}</th>
              <th scope="col" className={cn(RESTOK.th, RESTOK.thEnd)}>{t("restok.col.left")}</th>
              <th scope="col" className={cn(RESTOK.th, RESTOK.thEnd)}>{t("restok.col.quantity")}</th>
              <th scope="col" className={cn(RESTOK.th, RESTOK.thEnd)}>{t("restok.col.cost")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => {
              const key = restokKey(item);
              const selected = key === selectedKey;
              const cell = cn(RESTOK.td, selected && RESTOK.cellSelected);
              return (
                <tr
                  key={key}
                  onClick={() => onSelect(key)}
                  className={cn(RESTOK.row, index === items.length - 1 && RESTOK.lastRow)}
                >
                  {/* Choosing an item does not open its panel. */}
                  <td className={cn(cell, RESTOK.choose)} onClick={(event) => event.stopPropagation()}>
                    {choose(item)}
                  </td>
                  <td className={cell}>
                    <button type="button" aria-pressed={selected} className={RESTOK.rowButton}>
                      {item.name}
                    </button>
                  </td>
                  {showBranch ? <td className={cell}>{item.branch_name}</td> : null}
                  <td className={cell}>
                    <span className={RESTOK.stock}>
                      {formatNumber(item.current_stock)}
                      <span className={RESTOK.state[item.state]}>{t(`restok.state.${item.state}`)}</span>
                    </span>
                  </td>
                  <td className={cn(cell, RESTOK.number)}>{formatNumber(item.weekly_average)}</td>
                  <td className={cn(cell, RESTOK.number)}>{left(item)}</td>
                  <td className={cn(cell, RESTOK.number, RESTOK.strong)}>{amount(item)}</td>
                  <td className={cn(cell, RESTOK.number)}>
                    {item.cost === null ? <span className={RESTOK.noValue}>—</span> : formatRupiah(item.cost)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className={cn(RESTOK.list, "md:hidden")}>
        {items.map((item) => {
          const key = restokKey(item);
          return (
            <li key={key} className="flex items-stretch">
              {/* The whole strip is the tap target. */}
              <label className={RESTOK.listChoose}>{choose(item)}</label>
              <button
                type="button"
                aria-pressed={key === selectedKey}
                onClick={() => onSelect(key)}
                className={cn(RESTOK.listItem, "min-w-0 flex-1 items-start", key === selectedKey && RESTOK.listItemSelected)}
              >
                <span className={RESTOK.listText}>
                  {item.name}
                  <span className={RESTOK.meta}>
                    {showBranch ? `${item.branch_name} · ` : ""}
                    {t("restok.list.stock", { stock: formatNumber(item.current_stock), unit: item.unit })}
                  </span>
                  <span className={cn(RESTOK.state[item.state], "mt-1")}>{t(`restok.state.${item.state}`)}</span>
                </span>
                <span className={RESTOK.listEnd}>
                  <span className={RESTOK.strong}>{t("restok.list.buy", { amount: amount(item) })}</span>
                  <span className={RESTOK.meta}>{left(item)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

"use client";

import { RevealItem, RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Checkbox } from "@/app/components/ui/checkbox";
import { DataTable, type DataColumn, type SortedHeader } from "@/app/components/ui/data-table";
import { Item, ItemActions, ItemContent, ItemDescription } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import type { RestockItem } from "@/app/lib/restock-client";
import { RESTOK } from "@/app/lib/restok-ui";
import { restokKey, runsOut } from "@/app/lib/restok-view";
import { cn } from "@/app/lib/utils";

const STATE = { out: "danger", critical: "warning", reorder: "muted" } as const;

/** Nothing for a stock that is still safe, as in Inventaris. */
export function StateBadge({ state, className }: { state: RestockItem["state"]; className?: string }) {
  const { t } = useTranslation();
  if (state === "safe") return null;
  return (
    <Badge variant={STATE[state]} className={cn("font-normal", className)}>
      {t(`restok.state.${state}`)}
    </Badge>
  );
}

const amount = (item: RestockItem) => `${formatNumber(item.quantity)} ${item.unit}`;

function useLeftText() {
  const { t } = useTranslation();
  return (item: RestockItem) => {
    const { key, params } = runsOut(item);
    return t(key, params);
  };
}

/**
 * The columns from 768 px; without a click the most urgent comes first, in the order of the server.
 * `compact`: the detail panel is open beside the table, so the branch moves under the item
 * and the weekly sales (which the panel shows) go.
 */
export function useRestokColumns(showBranch: boolean, compact: boolean): DataColumn<RestockItem>[] {
  const { t } = useTranslation();
  const left = useLeftText();
  return [
    {
      id: "item",
      title: t("restok.col.item"),
      sortBy: (item) => item.name,
      className: compact ? undefined : "min-w-44",
      cell: (item) =>
        compact && showBranch ? (
          <span className="min-w-0">
            {item.name}
            <ItemDescription>{item.branch_name}</ItemDescription>
          </span>
        ) : (
          item.name
        ),
    },
    {
      id: "branch",
      title: t("restok.col.branch"),
      sortBy: (item) => item.branch_name,
      cell: (item) => item.branch_name,
      hidden: !showBranch || compact,
    },
    {
      id: "stock",
      title: t("restok.col.stock"),
      numeric: true,
      lowFirst: true,
      sortBy: (item) => item.current_stock,
      cell: (item) => (
        <span className={RESTOK.stock}>
          {formatNumber(item.current_stock)}
          <StateBadge state={item.state} />
        </span>
      ),
    },
    {
      id: "weekly",
      title: t("restok.col.weekly"),
      numeric: true,
      sortBy: (item) => item.weekly_average,
      hidden: compact,
      cell: (item) => formatNumber(item.weekly_average),
    },
    {
      id: "left",
      title: t("restok.col.left"),
      numeric: true,
      lowFirst: true,
      sortBy: (item) => (item.current_stock <= 0 ? -1 : (item.days_left ?? undefined)),
      cell: left,
    },
    {
      id: "quantity",
      title: t("restok.col.quantity"),
      numeric: true,
      sortBy: (item) => item.quantity,
      cell: (item) => <span className={RESTOK.strong}>{amount(item)}</span>,
    },
    {
      id: "cost",
      title: t("restok.col.cost"),
      numeric: true,
      sortBy: (item) => item.cost ?? undefined,
      cell: (item) => (item.cost === null ? <span className={RESTOK.noValue}>—</span> : formatRupiah(item.cost)),
    },
  ];
}

interface RestokRowsProps {
  headers: SortedHeader<RestockItem>[];
  items: RestockItem[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onSort: () => void;
  /** Keys of the items on the shopping list. */
  chosen: ReadonlySet<string>;
  onChoose: (keys: string[], chosen: boolean) => void;
  /** False while the page shows one branch. */
  showBranch: boolean;
  compact: boolean;
}

/** Table from 768 px, one list row per item on phones. */
export function RestokRows({ headers, items, selectedKey, onSelect, onSort, chosen, onChoose, showBranch, compact }: RestokRowsProps) {
  const { t } = useTranslation();
  const left = useLeftText();

  const pageKeys = items.map(restokKey);
  const choose = (item: RestockItem) => (
    <Checkbox
      checked={chosen.has(restokKey(item))}
      onCheckedChange={(checked) => onChoose([restokKey(item)], checked === true)}
      aria-label={t("restok.choose", { name: item.name, branch: item.branch_name })}
    />
  );

  return (
    <>
      <RevealItem className="hidden md:block">
        <DataTable
          tall={compact && showBranch}
          label={t("restok.title")}
          headers={headers}
          rows={items}
          rowKey={restokKey}
          selectedKey={selectedKey}
          onSelect={onSelect}
          onSort={onSort}
          choose={{
            head: (
              <Checkbox
                checked={pageKeys.every((key) => chosen.has(key))}
                onCheckedChange={(checked) => onChoose(pageKeys, checked === true)}
                aria-label={t("restok.choose_page")}
              />
            ),
            cell: choose,
          }}
          className={compact ? undefined : "min-w-150"}
        />
      </RevealItem>

      <ul className={cn(RESTOK.list, "md:hidden")}>
        {items.map((item) => {
          const key = restokKey(item);
          return (
            <RevealRow key={key} className="flex items-stretch">
              {/* The whole strip is the tap target. */}
              <label className={RESTOK.listChoose}>{choose(item)}</label>
              <Item asChild className="min-w-0 flex-1 items-start">
                <button type="button" aria-pressed={key === selectedKey} onClick={() => onSelect(key)}>
                  <ItemContent>
                    {item.name}
                    <ItemDescription>
                      {showBranch ? `${item.branch_name} · ` : ""}
                      {t("restok.list.stock", { stock: formatNumber(item.current_stock), unit: item.unit })}
                    </ItemDescription>
                    <StateBadge state={item.state} className="mt-1" />
                  </ItemContent>
                  <ItemActions className="gap-1">
                    <span className={RESTOK.strong}>{t("restok.list.buy", { amount: amount(item) })}</span>
                    <ItemDescription>{left(item)}</ItemDescription>
                  </ItemActions>
                </button>
              </Item>
            </RevealRow>
          );
        })}
      </ul>
    </>
  );
}

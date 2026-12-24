"use client";

import Link from "next/link";
import { ArrowLeftRight, ClipboardCheck, Pencil } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import type { RecentMovementsState } from "@/app/hooks/usePergerakanData";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import { formatRange, problemChips, type ProductRow } from "@/app/lib/inventaris-view";
import { buildMovementRows } from "@/app/lib/pergerakan-view";
import type { RestockItem } from "@/app/lib/restock-client";
import { DockedPanel } from "../DockedPanel";
import { SavedNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { quantityLabel, stockLabel } from "../pergerakan/gerak-text";
import { shortDate } from "../shift-kas/shift-text";
import { ProblemChips } from "./ProblemChips";
import { RestokNote } from "./RestokNote";
import { CellPill } from "./StockMatrixTable";

interface ProductDetailProps extends PanelFrame {
  row: ProductRow;
  recent: RecentMovementsState;
  /** Restock advice of `row`, one per branch that needs it. */
  restock: readonly RestockItem[];
  /** "Tersimpan …", right after Barang baru or Ubah barang. */
  savedNote: string | null;
  /** Absent when this account cannot change products here. */
  onEdit?: () => void;
  onClose: () => void;
}

function Box({ label, value, sub }: { label: string; value: string; sub?: string | null }) {
  return (
    <div className={INVENTARIS.box}>
      <p className={INVENTARIS.boxLabel}>{label}</p>
      <p className={INVENTARIS.boxValue}>{value}</p>
      {sub ? <p className={INVENTARIS.boxSub}>{sub}</p> : null}
    </div>
  );
}

/** "Pergerakan terakhir": what changed, where, when, and what remained. */
function RecentMovements({ recent, titleId }: { recent: RecentMovementsState; titleId: string }) {
  const { t, lang } = useTranslation();
  const rows = buildMovementRows(recent.items ?? []);
  return (
    <section aria-labelledby={`${titleId}-recent`} className="flex flex-col gap-1">
      <p id={`${titleId}-recent`} className={INVENTARIS.sectionLabel}>
        {t("gerak.recent.title")}
      </p>
      {recent.items == null ? (
        <p role="status" className="m-0 py-2 text-small text-text-secondary">
          {t(recent.isError ? "gerak.recent.error" : "gerak.recent.loading")}
        </p>
      ) : rows.length === 0 ? (
        <p className="m-0 py-2 text-small text-text-secondary">{t("gerak.recent.empty")}</p>
      ) : (
        <ul className={INVENTARIS.branchList}>
          {rows.map((row) => (
            <li key={row.id} className={INVENTARIS.branchRow}>
              <span className={INVENTARIS.branchName}>
                {t(`gerak.kind.${row.kind}`)} · {row.branch}
                <span className={INVENTARIS.branchLimits}>
                  {shortDate(row.day, lang)}, {formatClock(row.minutes, lang)}
                </span>
              </span>
              <span className="shrink-0 text-right text-body tabular-nums">
                <span className="block font-medium">{quantityLabel(row)}</span>
                <span className="block text-caption text-text-secondary">
                  {t("gerak.list.stock", { stock: stockLabel(row) })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Real fields only: name, SKU, category, supplier, photo when there is one,
 * prices, minimum and reorder point, totals, stock per branch, and the last
 * movements. The restock advice appears only where stock is low (SPEC 4.7).
 */
function ProductDetail({ row, recent, restock, savedNote, onEdit, onClose, inDialog, titleId }: ProductDetailProps) {
  const { t } = useTranslation();
  const unit = row.unit ? ` ${row.unit}` : "";
  const stocked = row.cells.filter((cell) => cell.current != null);
  const barcode = row.barcode ? t("inventaris.panel.barcode", { code: row.barcode }) : null;
  const meta = [barcode, row.category, row.supplier].filter((part): part is string => Boolean(part));
  return (
    <>
      <PanelHead title={row.name} onClose={onClose} inDialog={inDialog} titleId={titleId}>
        <PanelMeta>
          <span className={INVENTARIS.panelSku}>{row.sku}</span>
          {meta.map((part) => (
            <span key={part}> · {part}</span>
          ))}
        </PanelMeta>
      </PanelHead>

      {savedNote ? <SavedNote>{savedNote}</SavedNote> : null}

      {row.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- product photos are arbitrary external URLs
        <img src={row.imageUrl} alt={t("inventaris.panel.photo_alt", { name: row.name })} className={INVENTARIS.photo} />
      ) : null}

      <ProblemChips chips={problemChips(row)} variant="panel" />

      <div className={INVENTARIS.boxes}>
        <Box label={t("inventaris.panel.price")} value={formatRupiah(row.price)} />
        <Box
          label={t("inventaris.panel.cost")}
          value={row.costPrice != null ? formatRupiah(row.costPrice) : "—"}
          sub={row.costPrice == null ? t("inventaris.panel.cost_missing") : null}
        />
        <Box
          label={t("inventaris.panel.min_reorder")}
          value={row.minRange ? `${formatRange(row.minRange)} · ${formatRange(row.reorderRange)}${unit}` : "—"}
        />
        <Box
          label={
            row.cells.length === 1
              ? t("inventaris.panel.total_one", { branch: row.cells[0].branchName })
              : stocked.length === 1
                ? t("inventaris.panel.total_single")
                : t("inventaris.panel.total", { count: stocked.length })
          }
          value={row.total == null ? "—" : `${formatNumber(row.total)}${unit}`}
          sub={row.stockValue ? t("inventaris.panel.total_value", { value: formatRupiah(row.stockValue) }) : null}
        />
      </div>

      {row.cells.length > 0 ? (
        <section aria-labelledby={`${titleId}-branches`} className="flex flex-col gap-1">
          <p id={`${titleId}-branches`} className={INVENTARIS.sectionLabel}>
            {t("inventaris.panel.branches")}
          </p>
          <ul className={INVENTARIS.branchList}>
            {row.cells.map((cell) => (
              <li key={cell.storeNbr} className={INVENTARIS.branchRow}>
                <span className={INVENTARIS.branchName}>
                  {cell.branchName}
                  <span className={INVENTARIS.branchLimits}>
                    {cell.current == null
                      ? t("inventaris.panel.not_stocked")
                      : t("inventaris.panel.branch_limits", {
                          min: formatNumber(cell.min ?? 0),
                          reorder: formatNumber(cell.reorder ?? 0),
                        })}
                  </span>
                </span>
                <span className={INVENTARIS.branchStock}>
                  {cell.state === "habis" || cell.state === "kritis" || cell.state === "pesan_ulang" ? (
                    <span aria-hidden="true" className="text-caption text-text-secondary">
                      {t(`inventaris.state.${cell.state}`)}
                    </span>
                  ) : null}
                  <CellPill state={cell.state} value={cell.current} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <RestokNote advice={restock} titleId={titleId} />

      <RecentMovements recent={recent} titleId={titleId} />

      {onEdit ? (
        <div className={INVENTARIS.panelActions}>
          <Button variant="outline" onClick={onEdit} className="w-full">
            <Pencil aria-hidden="true" />
            {t("inventaris.edit")}
          </Button>
          {stocked.length > 0 ? (
            <>
              <Button asChild variant="outline" className="flex-1">
                <Link href={`/pergerakan-stok?transfer=${row.id}`}>
                  <ArrowLeftRight aria-hidden="true" />
                  {t("gerak.kind.transfer")}
                </Link>
              </Button>
              <Button asChild variant="outline" className="flex-1">
                <Link href={`/pergerakan-stok/opname?barang=${row.id}`}>
                  <ClipboardCheck aria-hidden="true" />
                  {t("opname.open")}
                </Link>
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

interface ProductPanelProps extends Omit<ProductDetailProps, "row" | keyof PanelFrame> {
  row: ProductRow | null;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

export function ProductPanel({ row, docked, ...detail }: ProductPanelProps) {
  return (
    <DockedPanel open={row != null} docked={docked} onClose={detail.onClose}>
      {(frame) => (row ? <ProductDetail key={row.id} row={row} {...detail} {...frame} /> : null)}
    </DockedPanel>
  );
}

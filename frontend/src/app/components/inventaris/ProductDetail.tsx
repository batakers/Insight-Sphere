"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { ArrowLeftRight, Check, ClipboardCheck, Pencil, X } from "lucide-react";
import type { RecentMovementsState } from "@/app/hooks/usePergerakanData";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { Z } from "@/app/lib/elevation";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import { formatRange, problemChips, type ProductRow } from "@/app/lib/inventaris-view";
import { buildMovementRows } from "@/app/lib/pergerakan-view";
import type { RestockItem } from "@/app/lib/restock-client";
import { cn } from "@/app/lib/utils";
import { quantityLabel, stockLabel } from "../pergerakan/gerak-text";
import { shortDate } from "../shift-kas/shift-text";
import { ProblemChips } from "./ProblemChips";
import { RestokNote } from "./RestokNote";
import { CellPill } from "./StockMatrixTable";

interface ProductDetailProps {
  row: ProductRow;
  recent: RecentMovementsState;
  /** Restock advice of `row`, one per branch that needs it. */
  restock: readonly RestockItem[];
  /** "Tersimpan …", right after Barang baru or Ubah barang. */
  savedNote: string | null;
  /** Absent when this account cannot change products here. */
  onEdit?: () => void;
  onClose: () => void;
  /** Inside the sheet the heading is the dialog title. */
  inDialog: boolean;
  titleId: string;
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
  // In the sheet Radix gives the title its own id (aria-labelledby of the dialog),
  // so the prop must be absent there: an explicit undefined would override it.
  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={INVENTARIS.panelTitle}>
      {row.name}
    </h2>
  );

  return (
    <>
      <div className={INVENTARIS.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={INVENTARIS.panelMeta}>
            <span className={INVENTARIS.panelSku}>{row.sku}</span>
            {meta.map((part) => (
              <span key={part}> · {part}</span>
            ))}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("inventaris.panel.close")} className={INVENTARIS.close}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {savedNote ? (
        <p role="status" className={INVENTARIS.saved}>
          <span aria-hidden="true" className={INVENTARIS.savedIcon}>
            <Check className="size-3.5" />
          </span>
          {savedNote}
        </p>
      ) : null}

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
          <button type="button" onClick={onEdit} className={cn(INVENTARIS.outlineButton, "w-full")}>
            <Pencil className="size-4" aria-hidden="true" />
            {t("inventaris.edit")}
          </button>
          {stocked.length > 0 ? (
            <>
              <Link href={`/pergerakan-stok?transfer=${row.id}`} className={cn(INVENTARIS.outlineButton, "flex-1")}>
                <ArrowLeftRight className="size-4" aria-hidden="true" />
                {t("gerak.kind.transfer")}
              </Link>
              <Link
                href={`/pergerakan-stok/opname?barang=${row.id}`}
                className={cn(INVENTARIS.outlineButton, "flex-1")}
              >
                <ClipboardCheck className="size-4" aria-hidden="true" />
                {t("opname.open")}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

interface ProductPanelProps {
  row: ProductRow | null;
  /** Last movements of `row`, loaded by the page. */
  recent: RecentMovementsState;
  restock: readonly RestockItem[];
  savedNote: string | null;
  onEdit?: () => void;
  onClose: () => void;
  /** From 1280 px the panel sits beside the table; below it is a sheet. */
  docked: boolean;
}

/** Right panel (desktop) or sheet: full screen on phones, from the right on tablets. */
export function ProductPanel({ row, recent, restock, savedNote, onEdit, onClose, docked }: ProductPanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  // Keep the last product while the sheet fades out, so it never flashes empty.
  const [lastRow, setLastRow] = useState(row);
  if (row && row !== lastRow) setLastRow(row);
  const shown = row ?? lastRow;

  if (docked) {
    if (!row) return null;
    return (
      <aside aria-labelledby={titleId} className={INVENTARIS.aside}>
        <div className={INVENTARIS.panelScroll}>
          <ProductDetail
            row={row}
            recent={recent}
            restock={restock}
            savedNote={savedNote}
            onEdit={onEdit}
            onClose={onClose}
            inDialog={false}
            titleId={titleId}
          />
        </div>
      </aside>
    );
  }

  return (
    <Dialog.Root
      open={row != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, INVENTARIS.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, INVENTARIS.sheet)}>
          {shown ? (
            <div className={INVENTARIS.panelScroll}>
              <ProductDetail
                row={shown}
                recent={recent}
                restock={restock}
                savedNote={savedNote}
                onEdit={onEdit}
                onClose={onClose}
                inDialog
                titleId={titleId}
              />
            </div>
          ) : (
            <Dialog.Title className="sr-only">{t("inventaris.panel.branches")}</Dialog.Title>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Minus, Plus, Printer, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { ApproverFields } from "@/app/components/pos/ApproverFields";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate } from "@/app/lib/beranda-view";
import { Z } from "@/app/lib/elevation";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import {
  classifyRefundError,
  emptyRefund,
  isDamaged,
  isRefundReady,
  MAX_REFUND_NOTE,
  receiptNumber,
  REFUND_REASONS,
  refundAmount,
  refundLines,
  refundRequest,
  refundTotal,
  type RefundDraft,
  type RefundError,
  type RefundLine,
} from "@/app/lib/refund-view";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { buildTransactionRows } from "@/app/lib/riwayat-view";
import { isValidPin } from "@/app/lib/sign-in";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import type { RefundRequest, RefundResponse, TransactionDetail } from "@/app/types/pos";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";

interface RefundDialogProps {
  /** Penjualan dari panel; null berarti nomor struknya diketik dulu. */
  sale: TransactionDetail | null;
  /** False untuk admin dan pemilik: tanpa PIN. */
  needsApproval: boolean;
  onFind: (number: string) => Promise<TransactionDetail>;
  onSubmit: (sale: TransactionDetail, request: RefundRequest) => Promise<RefundResponse>;
  /** Cetak bukti refund; false kalau browser memblokir jendelanya. */
  onPrint: (sale: TransactionDetail, refund: RefundResponse) => boolean;
  onClose: () => void;
}

/** Jawaban yang membuat PIN harus diketik ulang. */
const RETYPE_PIN: ReadonlySet<RefundError> = new Set(["rejected", "not_allowed", "locked"]);

/**
 * Refund (SPEC 4.4): nomor struk, barang dan alasannya, PIN atasan, lalu uang
 * yang harus dikembalikan menurut server. Satu layar penuh di HP.
 *
 * Dipasang halaman hanya selama terbuka, jadi username dan PIN hilang begitu
 * dialog ditutup.
 */
export function RefundDialog({ sale: given, needsApproval, onFind, onSubmit, onPrint, onClose }: RefundDialogProps) {
  const { t } = useTranslation();
  const [sale, setSale] = useState(given);
  const [done, setDone] = useState<RefundResponse | null>(null);
  // Tidak ada Dialog.Trigger (dialog dipasang hanya selama terbuka), jadi tombol pembukanya diingat di sini.
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const contentRef = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, KASIR.discount.overlay)} />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            // Kolom nomor langsung bisa diisi atau di-scan; tanpa kolom itu, fokus ke dialognya.
            (contentRef.current?.querySelector<HTMLElement>("[data-autofocus]") ?? contentRef.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener?.isConnected) opener.focus();
          }}
          className={cn(Z.modal, KASIR.discount.dialog)}
        >
          <div className={KASIR.discount.head}>
            <div className="min-w-0">
              <Dialog.Title className={KASIR.discount.title}>{t(done ? "refund.done.title" : "refund.title")}</Dialog.Title>
              {sale ? <SaleFacts sale={sale} /> : null}
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label={t("refund.close")} className={KASIR.discount.close}>
                <X className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {sale && done ? (
            <RefundDone done={done} onPrint={() => onPrint(sale, done)} onClose={onClose} />
          ) : sale ? (
            <RefundForm
              sale={sale}
              needsApproval={needsApproval}
              onSubmit={async (request) => setDone(await onSubmit(sale, request))}
              onClose={onClose}
            />
          ) : (
            <FindSale onFind={async (number) => setSale(await onFind(number))} onClose={onClose} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** "F1DC341A · Jumat, 18 Des 14.31 · Cempaka Putih · Ayu" */
function SaleFacts({ sale }: { sale: TransactionDetail }) {
  const { t, lang } = useTranslation();
  const [row] = buildTransactionRows([sale]);
  return (
    <p className={KASIR.discount.meta}>
      <span className={RIWAYAT.code}>{row.code}</span>
      {` · ${formatFactsDate(`${row.day}T12:00:00+07:00`, lang)} ${formatClock(row.minutes, lang)}`}
      {` · ${branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })} · ${cashierLabel(t, row)}`}
    </p>
  );
}

function ErrorNote({ id, kind }: { id: string; kind: RefundError }) {
  const { t } = useTranslation();
  return (
    <p id={id} role="alert" className={cn(KASIR.order.error, KASIR.discount.error)}>
      {t(`refund.error.${kind}`)}
    </p>
  );
}

/* -------------------------------------------------------------------------
 * 1. Nomor struk
 * -----------------------------------------------------------------------*/

function FindSale({ onFind, onClose }: { onFind: (number: string) => Promise<void>; onClose: () => void }) {
  const { t } = useTranslation();
  const ids = useId();
  const [raw, setRaw] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<RefundError | null>(null);
  const number = receiptNumber(raw);

  const find = async () => {
    if (!number || searching) return;
    setSearching(true);
    setError(null);
    try {
      await onFind(number);
    } catch (failure) {
      setError(classifyRefundError(failure));
      setSearching(false);
    }
  };

  return (
    <>
      <div className={KASIR.discount.body}>
        <div>
          <label htmlFor={`${ids}-number`} className={RIWAYAT.label}>
            {t("refund.number.label")}
          </label>
          <input
            data-autofocus
            id={`${ids}-number`}
            type="text"
            value={raw}
            onChange={(event) => {
              setRaw(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") void find();
            }}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={40}
            aria-describedby={error ? `${ids}-error` : `${ids}-help`}
            className={cn(RIWAYAT.input, RIWAYAT.code, "uppercase")}
          />
          <p id={`${ids}-help`} className={RIWAYAT.fieldHelp}>
            {t("refund.number.help")}
          </p>
        </div>
      </div>
      {error ? <ErrorNote id={`${ids}-error`} kind={error} /> : null}
      <div className={KASIR.discount.foot}>
        <button type="button" onClick={onClose} className={KASIR.success.next}>
          {t("refund.cancel")}
        </button>
        <button type="button" onClick={() => void find()} disabled={!number || searching} className={KASIR.discount.submit}>
          {searching ? <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" /> : null}
          {t(searching ? "refund.number.searching" : "refund.number.find")}
        </button>
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------
 * 2. Barang, alasan, dan persetujuan
 * -----------------------------------------------------------------------*/

interface RefundFormProps {
  sale: TransactionDetail;
  needsApproval: boolean;
  onSubmit: (request: RefundRequest) => Promise<void>;
  onClose: () => void;
}

function RefundForm({ sale, needsApproval, onSubmit, onClose }: RefundFormProps) {
  const { t } = useTranslation();
  const ids = useId();
  const [lines] = useState(() => refundLines(sale));
  const [draft, setDraft] = useState<RefundDraft>(() => emptyRefund(lines));
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ kind: RefundError } | null>(
    sale.refund_state === "open" ? null : { kind: sale.refund_state },
  );
  // Satu refund, satu id: kiriman ulang setelah jaringan putus tidak tercatat dua kali.
  const [clientId] = useState(() => crypto.randomUUID());
  const usernameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const errorId = `${ids}-error`;

  // PIN salah atau ditolak: kembali ke kolom yang harus diisi ulang.
  useEffect(() => {
    if (!error || !RETYPE_PIN.has(error.kind)) return;
    (error.kind === "not_allowed" ? usernameRef : pinRef).current?.focus();
  }, [error]);

  const change = (patch: Partial<RefundDraft>) => {
    setError(null);
    setDraft((previous) => ({ ...previous, ...patch }));
  };
  const setQuantity = (line: RefundLine, quantity: number) =>
    change({ quantities: { ...draft.quantities, [line.id]: Math.min(line.left, Math.max(0, quantity)) } });

  const ready =
    sale.refund_state === "open" &&
    isRefundReady(lines, draft) &&
    (!needsApproval || (username.trim() !== "" && isValidPin(pin)));

  const submit = async () => {
    const request = ready ? refundRequest(lines, draft, needsApproval ? { username, pin } : null, clientId) : null;
    if (!request || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(request);
    } catch (failure) {
      const kind = classifyRefundError(failure);
      if (RETYPE_PIN.has(kind)) setPin("");
      setError({ kind });
      setSubmitting(false);
    }
  };

  if (sale.refund_state !== "open") {
    return (
      <>
        <ErrorNote id={errorId} kind={sale.refund_state} />
        <div className={cn(KASIR.discount.foot, "grid-cols-1")}>
          <button type="button" onClick={onClose} className={KASIR.success.next}>
            {t("refund.done.close")}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={KASIR.discount.body}>
        <ul aria-label={t("refund.items")} className={KASIR.discount.items}>
          {lines.map((line) => {
            const quantity = draft.quantities[line.id] ?? 0;
            return (
              <li key={line.id} className="flex flex-col gap-1.5 border-b border-border-divider py-2.5 last:border-b-0">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className={KASIR.order.lineName}>{line.name}</p>
                    <p className={KASIR.order.lineMeta}>
                      {t(line.refunded > 0 ? "refund.left_of" : "refund.bought", {
                        left: formatNumber(line.left),
                        count: formatNumber(line.quantity),
                      })}
                      {quantity > 0 ? ` · ${formatRupiah(refundAmount(line, quantity))}` : null}
                    </p>
                  </div>
                  <span className={KASIR.order.lineStepper}>
                    <button
                      type="button"
                      onClick={() => setQuantity(line, quantity - 1)}
                      disabled={quantity === 0}
                      aria-label={t("refund.less", { name: line.name })}
                      className={KASIR.card.stepMinus}
                    >
                      <Minus className={SIZE.iconSm} aria-hidden="true" />
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={quantity}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => setQuantity(line, Number(event.target.value.replace(/\D/g, "")))}
                      aria-label={t("refund.quantity", { name: line.name })}
                      className={RIWAYAT.quantityInput}
                    />
                    <button
                      type="button"
                      onClick={() => setQuantity(line, quantity + 1)}
                      disabled={quantity === line.left}
                      aria-label={t("refund.more", { name: line.name })}
                      className={quantity === line.left ? KASIR.card.addDisabled : KASIR.card.add}
                    >
                      <Plus className={SIZE.iconSm} strokeWidth={2.25} aria-hidden="true" />
                    </button>
                  </span>
                </div>
                {quantity > 0 && !line.isService ? (
                  <label className={RIWAYAT.checkRow}>
                    <input
                      type="checkbox"
                      checked={isDamaged(draft, line.id)}
                      onChange={(event) => change({ damaged: { ...draft.damaged, [line.id]: event.target.checked } })}
                      className={RIWAYAT.checkbox}
                    />
                    {t("refund.damaged")}
                  </label>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div>
          <label htmlFor={`${ids}-reason`} className={RIWAYAT.label}>
            {t("refund.reason")}
          </label>
          <div className={RIWAYAT.selectField}>
            <select
              id={`${ids}-reason`}
              value={draft.reason ?? ""}
              onChange={(event) =>
                change({ reason: REFUND_REASONS.find((reason) => reason === event.target.value) ?? null })
              }
              className={RIWAYAT.selectInput}
            >
              <option value="" disabled>
                {t("refund.reason.choose")}
              </option>
              {REFUND_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {t(`refund.reason.${reason}`)}
                </option>
              ))}
            </select>
            <ChevronDown className={RIWAYAT.selectInputIcon} aria-hidden="true" />
          </div>
        </div>
        <div>
          <label htmlFor={`${ids}-note`} className={RIWAYAT.label}>
            {t(draft.reason === "other" ? "refund.note_required" : "refund.note")}
          </label>
          <input
            id={`${ids}-note`}
            type="text"
            value={draft.note}
            maxLength={MAX_REFUND_NOTE}
            onChange={(event) => change({ note: event.target.value })}
            autoComplete="off"
            className={RIWAYAT.input}
          />
        </div>

        <div className={KASIR.success.box} aria-live="polite">
          <div className={KASIR.success.headline}>
            <span className={KASIR.success.headlineLabel}>{t("refund.total")}</span>
            <span className={KASIR.discount.total}>{formatRupiah(refundTotal(lines, draft))}</span>
          </div>
          <p className={RIWAYAT.itemMeta}>
            {t(sale.payment_method === "CASH" ? "refund.from_drawer" : "refund.by_hand")}
          </p>
        </div>

        {needsApproval ? (
          <ApproverFields
            ids={ids}
            username={username}
            onUsername={setUsername}
            pin={pin}
            onPin={setPin}
            invalid={error?.kind === "not_allowed" ? "username" : error?.kind === "rejected" ? "pin" : null}
            errorId={error ? errorId : undefined}
            onSubmit={() => void submit()}
            usernameRef={usernameRef}
            pinRef={pinRef}
          />
        ) : null}
      </div>

      {/* Di luar bagian yang menggulir, supaya pesannya selalu terlihat di atas tombol. */}
      {error ? <ErrorNote id={errorId} kind={error.kind} /> : null}
      <div className={KASIR.discount.foot}>
        <button type="button" onClick={onClose} className={KASIR.success.next}>
          {t("refund.cancel")}
        </button>
        <button type="button" onClick={() => void submit()} disabled={!ready || submitting} className={KASIR.discount.submit}>
          {submitting ? <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" /> : null}
          {t(submitting ? "refund.saving" : needsApproval ? "refund.approve" : "refund.submit")}
        </button>
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------
 * 3. Tercatat
 * -----------------------------------------------------------------------*/

function RefundDone({ done, onPrint, onClose }: { done: RefundResponse; onPrint: () => boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [printBlocked, setPrintBlocked] = useState(false);
  return (
    <>
      <div role="status" className={KASIR.success.box}>
        <div className={KASIR.success.head}>
          <span className={KASIR.success.check}>
            <Check className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className={KASIR.success.headlineLabel}>
              {t(done.payment_method === "CASH" ? "refund.done.give_cash" : "refund.done.give_by_hand")}
            </p>
            <p className={KASIR.success.headlineValue}>{formatRupiah(done.total_amount)}</p>
          </div>
        </div>
      </div>
      {printBlocked ? (
        <p role="alert" className={cn(KASIR.order.error, KASIR.discount.error)}>
          {t("riwayat.panel.print_blocked")}
        </p>
      ) : null}
      <div className={KASIR.discount.foot}>
        <button type="button" onClick={() => setPrintBlocked(!onPrint())} className={KASIR.success.next}>
          <Printer className={SIZE.iconMd} aria-hidden="true" />
          {t("refund.done.print")}
        </button>
        <button type="button" onClick={onClose} className={KASIR.discount.submit}>
          {t("refund.done.close")}
        </button>
      </div>
    </>
  );
}

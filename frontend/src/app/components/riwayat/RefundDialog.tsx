"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, Minus, Plus, Printer } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import { SelectField, TextField } from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { ApproverFields } from "@/app/components/pos/ApproverFields";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate } from "@/app/lib/beranda-view";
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
import { cn } from "@/app/lib/utils";
import type { RefundRequest, RefundResponse, TransactionDetail } from "@/app/types/pos";
import { ErrorNote } from "../Notes";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";
import { TaskBody, TaskDialog, TaskFoot } from "../TaskDialog";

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

  return (
    <TaskDialog
      title={t(done ? "refund.done.title" : "refund.title")}
      meta={sale ? <SaleFacts sale={sale} /> : null}
      closeLabel={t("refund.close")}
      onClose={onClose}
    >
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
    </TaskDialog>
  );
}

/** "F1DC341A · Jumat, 18 Des 14.31 · Cempaka Putih · Ayu" */
function SaleFacts({ sale }: { sale: TransactionDetail }) {
  const { t, lang } = useTranslation();
  const [row] = buildTransactionRows([sale]);
  return (
    <>
      <span className={RIWAYAT.code}>{row.code}</span>
      {` · ${formatFactsDate(`${row.day}T12:00:00+07:00`, lang)} ${formatClock(row.minutes, lang)}`}
      {` · ${branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })} · ${cashierLabel(t, row)}`}
    </>
  );
}

function RefundProblem({ id, kind }: { id: string; kind: RefundError }) {
  const { t } = useTranslation();
  return (
    <ErrorNote id={id} className="mt-3 shrink-0">
      {t(`refund.error.${kind}`)}
    </ErrorNote>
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
      <TaskBody>
        <TextField
          data-autofocus="always"
          id={`${ids}-number`}
          label={t("refund.number.label")}
          help={t("refund.number.help")}
          value={raw}
          onChange={(value) => {
            setRaw(value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") void find();
          }}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          maxLength={40}
          aria-describedby={error ? `${ids}-error` : `${ids}-number-note`}
          className={cn(RIWAYAT.code, "uppercase")}
        />
      </TaskBody>
      {error ? <RefundProblem id={`${ids}-error`} kind={error} /> : null}
      <TaskFoot>
        <Button variant="outline" size="xl" onClick={onClose}>
          {t("refund.cancel")}
        </Button>
        <Button size="xl" onClick={() => void find()} disabled={!number || searching}>
          {searching ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t(searching ? "refund.number.searching" : "refund.number.find")}
        </Button>
      </TaskFoot>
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
        <RefundProblem id={errorId} kind={sale.refund_state} />
        <TaskFoot className="grid-cols-1">
          <Button variant="outline" size="xl" onClick={onClose}>
            {t("refund.done.close")}
          </Button>
        </TaskFoot>
      </>
    );
  }

  return (
    <>
      <TaskBody>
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
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setQuantity(line, quantity - 1)}
                      disabled={quantity === 0}
                      aria-label={t("refund.less", { name: line.name })}
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    <Input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={quantity}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => setQuantity(line, Number(event.target.value.replace(/\D/g, "")))}
                      aria-label={t("refund.quantity", { name: line.name })}
                      className="w-13 px-1 text-center font-medium tabular-nums"
                    />
                    <Button
                      size="icon"
                      onClick={() => setQuantity(line, quantity + 1)}
                      disabled={quantity === line.left}
                      aria-label={t("refund.more", { name: line.name })}
                    >
                      <Plus strokeWidth={2.25} aria-hidden="true" />
                    </Button>
                  </span>
                </div>
                {quantity > 0 && !line.isService ? (
                  <label className={RIWAYAT.checkRow}>
                    <Checkbox
                      checked={isDamaged(draft, line.id)}
                      onCheckedChange={(checked) =>
                        change({ damaged: { ...draft.damaged, [line.id]: checked === true } })
                      }
                    />
                    {t("refund.damaged")}
                  </label>
                ) : null}
              </li>
            );
          })}
        </ul>

        <SelectField
          id={`${ids}-reason`}
          label={t("refund.reason")}
          value={draft.reason ?? ""}
          onChange={(value) => change({ reason: REFUND_REASONS.find((reason) => reason === value) ?? null })}
        >
          <option value="" disabled>
            {t("refund.reason.choose")}
          </option>
          {REFUND_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {t(`refund.reason.${reason}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          id={`${ids}-note`}
          label={t(draft.reason === "other" ? "refund.note_required" : "refund.note")}
          value={draft.note}
          maxLength={MAX_REFUND_NOTE}
          onChange={(note) => change({ note })}
        />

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
      </TaskBody>

      {/* Di luar bagian yang menggulir, supaya pesannya selalu terlihat di atas tombol. */}
      {error ? <RefundProblem id={errorId} kind={error.kind} /> : null}
      <TaskFoot>
        <Button variant="outline" size="xl" onClick={onClose}>
          {t("refund.cancel")}
        </Button>
        <Button size="xl" onClick={() => void submit()} disabled={!ready || submitting}>
          {submitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {t(submitting ? "refund.saving" : needsApproval ? "refund.approve" : "refund.submit")}
        </Button>
      </TaskFoot>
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
        <ErrorNote className="mt-3 shrink-0">{t("riwayat.panel.print_blocked")}</ErrorNote>
      ) : null}
      <TaskFoot>
        <Button variant="outline" size="xl" onClick={() => setPrintBlocked(!onPrint())}>
          <Printer aria-hidden="true" />
          {t("refund.done.print")}
        </Button>
        <Button size="xl" onClick={onClose}>
          {t("refund.done.close")}
        </Button>
      </TaskFoot>
    </>
  );
}

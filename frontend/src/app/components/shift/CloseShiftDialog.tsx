"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { EyeOff, Loader2, X } from "lucide-react";
import type { ShiftActions } from "@/app/hooks/useShift";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import { Z } from "@/app/lib/elevation";
import type { CashSessionResponse } from "@/app/lib/finance-client";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import {
  countTotal,
  EMPTY_COUNT,
  moneyLines,
  needsNote,
  resumeStep,
  SHIFT_LIMITS,
  type CashCount,
  type ShiftFailure,
} from "@/app/lib/shift-cash";
import { SHIFT_DIALOG } from "@/app/lib/shift-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { CashCounter } from "./CashCounter";
import { CountedTotal, DifferenceBox } from "./shift-money";

interface CloseShiftDialogProps {
  shift: CashSessionResponse;
  actions: Pick<ShiftActions, "count" | "close">;
  /** Ditinggal tanpa menutup shift; hitungannya tetap tersimpan di server. */
  onDismiss: () => void;
  onClosed: () => void;
}

/**
 * "Tutup shift" dalam dua langkah (papan "TutupShift", SPEC 4.3). Langkah 1
 * hitung buta: saldo seharusnya baru muncul setelah hitungan disimpan. Langkah 2
 * memakai jawaban server, dan selisih wajib diberi catatan.
 */
export function CloseShiftDialog({ shift: initial, actions, onDismiss, onClosed }: CloseShiftDialogProps) {
  const { t, lang } = useTranslation();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  /** Jawaban terakhir server; langkah 2 hanya memakai ini. */
  const [shift, setShift] = useState(initial);
  const [step, setStep] = useState(() => resumeStep(initial));
  const [count, setCount] = useState<CashCount>(EMPTY_COUNT);
  const [note, setNote] = useState("");
  const [noteMissing, setNoteMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ShiftFailure | null>(null);

  // Isi dialog berganti di tempat, jadi fokus dan pembaca layar mulai lagi dari judulnya.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    titleRef.current?.focus();
  }, [step]);

  const fail = (failure: ShiftFailure) => {
    if (failure === "count_again") setStep("count");
    // Pesannya muncul di bawah kolom catatan, jadi tidak diulang di atas tombol.
    if (failure === "note_required") setNoteMissing(true);
    else setError(failure);
  };

  const saveCount = async () => {
    const total = countTotal(count);
    if (total == null || busy) return;
    setBusy(true);
    setError(null);
    const answer = await actions.count(shift.id, total);
    setBusy(false);
    if (!answer.ok) return fail(answer.failure);
    setShift(answer.data);
    setStep("result");
  };

  const close = async () => {
    if (busy) return;
    if (needsNote(shift.difference) && note.trim() === "") {
      setNoteMissing(true);
      return;
    }
    setBusy(true);
    setError(null);
    const answer = await actions.close(shift.id, note.trim() || null);
    setBusy(false);
    if (answer.ok) onClosed();
    else fail(answer.failure);
  };

  const meta = [
    shift.cashier_name,
    shift.branch_name,
    t("shift.close.since", { time: formatClock(wibMinutes(shift.start_time), lang) }),
  ]
    .filter(Boolean)
    .join(" · ");
  const alert = error && (
    <p role="alert" className={cn(KASIR.order.error, SHIFT_DIALOG.error)}>
      {t(`shift.error.${error}`)}
    </p>
  );

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onDismiss(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, SHIFT_DIALOG.overlay)} />
        <Dialog.Content
          aria-describedby={undefined}
          onPointerDownOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const typing = window.matchMedia("(pointer: fine)").matches;
            (typing && firstRef.current ? firstRef.current : titleRef.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener?.isConnected) opener.focus();
          }}
          className={cn(Z.modal, SHIFT_DIALOG.dialog)}
        >
          <div className={SHIFT_DIALOG.head}>
            <div className="min-w-0">
              <p className={SHIFT_DIALOG.step}>{t(step === "count" ? "shift.close.step_1" : "shift.close.step_2")}</p>
              <Dialog.Title ref={titleRef} tabIndex={-1} className={cn(SHIFT_DIALOG.title, "outline-none")}>
                {t(step === "count" ? "shift.close.count_title" : "shift.close.result_title")}
              </Dialog.Title>
              <p className={SHIFT_DIALOG.meta}>{meta}</p>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label={t("shift.close.dismiss")} className={SHIFT_DIALOG.close}>
                <X className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          {step === "count" ? (
            <CountStep count={count} onChange={setCount} firstRef={firstRef} busy={busy} alert={alert} onSave={saveCount} />
          ) : (
            <ResultStep
              shift={shift}
              note={note}
              noteMissing={noteMissing}
              onNote={(next) => {
                setNote(next);
                setNoteMissing(false);
              }}
              busy={busy}
              alert={alert}
              onCountAgain={() => {
                setError(null);
                setStep("count");
              }}
              onClose={close}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface CountStepProps {
  count: CashCount;
  onChange: (count: CashCount) => void;
  firstRef: React.RefObject<HTMLInputElement | null>;
  busy: boolean;
  alert: React.ReactNode;
  onSave: () => Promise<void>;
}

/** Langkah 1. Sengaja tidak menerima angka shift apa pun. */
function CountStep({ count, onChange, firstRef, busy, alert, onSave }: CountStepProps) {
  const { t } = useTranslation();
  const total = countTotal(count);
  return (
    <>
      <div className={SHIFT_DIALOG.body}>
        <CashCounter count={count} onChange={onChange} firstRef={firstRef} />
        <CountedTotal total={total} />
        <p className={SHIFT_DIALOG.hint}>
          <EyeOff className={cn(SIZE.iconSm, "shrink-0")} aria-hidden="true" />
          {t("shift.close.blind")}
        </p>
      </div>
      {alert}
      <div className={SHIFT_DIALOG.footStack}>
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={total == null || busy}
          className={SHIFT_DIALOG.submit}
        >
          {busy && <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" />}
          {busy ? t("shift.close.saving") : t("shift.close.save_count")}
        </button>
      </div>
    </>
  );
}

interface ResultStepProps {
  shift: CashSessionResponse;
  note: string;
  noteMissing: boolean;
  onNote: (note: string) => void;
  busy: boolean;
  alert: React.ReactNode;
  onCountAgain: () => void;
  onClose: () => Promise<void>;
}

/** Langkah 2: dari mana saldo seharusnya datang, selisihnya, dan catatannya. */
function ResultStep({ shift, note, noteMissing, onNote, busy, alert, onCountAgain, onClose }: ResultStepProps) {
  const { t } = useTranslation();
  const ids = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const wantsNote = needsNote(shift.difference);

  useEffect(() => {
    if (noteMissing) noteRef.current?.focus();
  }, [noteMissing]);

  return (
    <>
      <div className={SHIFT_DIALOG.body}>
        {shift.difference != null && <DifferenceBox difference={Math.round(shift.difference) || 0} />}

        <dl className={SHIFT_DIALOG.lines}>
          {moneyLines(shift).map((line) => (
            <div key={line.key} className={SHIFT_DIALOG.line}>
              <dt className={SHIFT_DIALOG.lineLabel}>{t(`shift.line.${line.key}`)}</dt>
              <dd className={SHIFT_DIALOG.lineValue}>{formatRupiah(line.amount)}</dd>
            </div>
          ))}
          {shift.expected_closing_balance != null && (
            <div className={cn(SHIFT_DIALOG.line, SHIFT_DIALOG.lineStrong)}>
              <dt>{t("shift.close.expected")}</dt>
              <dd className={SHIFT_DIALOG.lineValue}>{formatRupiah(shift.expected_closing_balance)}</dd>
            </div>
          )}
          {shift.actual_closing_balance != null && (
            <div className={cn(SHIFT_DIALOG.line, SHIFT_DIALOG.lineStrong)}>
              <dt>{t("shift.count.total")}</dt>
              <dd className={SHIFT_DIALOG.lineValue}>{formatRupiah(shift.actual_closing_balance)}</dd>
            </div>
          )}
        </dl>
        {shift.qris_sales != null && (
          <p className={SHIFT_DIALOG.aside}>{t("shift.close.qris", { amount: formatRupiah(shift.qris_sales) })}</p>
        )}

        {wantsNote && (
          <div>
            <label htmlFor={`${ids}-note`} className={SHIFT_DIALOG.noteLabel}>
              {t("shift.close.note")} <span className={SHIFT_DIALOG.required}>· {t("shift.close.required")}</span>
            </label>
            <textarea
              ref={noteRef}
              id={`${ids}-note`}
              rows={2}
              required
              maxLength={SHIFT_LIMITS.maxNote}
              value={note}
              onChange={(event) => onNote(event.target.value)}
              aria-invalid={noteMissing || undefined}
              aria-describedby={noteMissing ? `${ids}-note-error` : undefined}
              className={SHIFT_DIALOG.note}
            />
            {noteMissing && (
              <p id={`${ids}-note-error`} role="alert" className="mt-1.5 mb-0 text-small text-danger-text">
                {t("shift.error.note_required")}
              </p>
            )}
          </div>
        )}
      </div>
      {alert}
      <div className={SHIFT_DIALOG.footHalves}>
        <button type="button" onClick={onCountAgain} disabled={busy} className={KASIR.success.next}>
          {t("shift.close.count_again")}
        </button>
        <button type="button" onClick={() => void onClose()} disabled={busy} className={SHIFT_DIALOG.submit}>
          {busy && <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" />}
          {busy ? t("shift.close.closing") : t("shift.close.submit")}
        </button>
      </div>
    </>
  );
}

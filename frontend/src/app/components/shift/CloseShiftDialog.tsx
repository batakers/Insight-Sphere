"use client";

import { useEffect, useId, useRef, useState } from "react";
import { EyeOff } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Field, FieldError } from "@/app/components/ui/field";
import { Label } from "@/app/components/ui/label";
import { Textarea } from "@/app/components/ui/textarea";
import type { ShiftActions } from "@/app/hooks/useShift";
import { useTranslation } from "@/app/i18n";
import { formatClock, wibMinutes } from "@/app/lib/beranda-view";
import type { CashSessionResponse } from "@/app/lib/finance-client";
import { formatRupiah } from "@/app/lib/format";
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
import { cn } from "@/app/lib/utils";
import { ErrorNote, Note } from "../Notes";
import { TaskBody, TaskDialog, TaskFoot } from "../TaskDialog";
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
    if (needsNote(shift.difference_to_explain) && note.trim() === "") {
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
  const alert = error && <ErrorNote className="mt-3 shrink-0">{t(`shift.error.${error}`)}</ErrorNote>;

  return (
    <TaskDialog
      title={t(step === "count" ? "shift.close.count_title" : "shift.close.result_title")}
      titleRef={titleRef}
      above={t(step === "count" ? "shift.close.step_1" : "shift.close.step_2")}
      meta={meta}
      closeLabel={t("shift.close.dismiss")}
      locked
      onClose={() => {
        if (!busy) onDismiss();
      }}
    >
      {step === "count" ? (
        <CountStep count={count} onChange={setCount} busy={busy} alert={alert} onSave={saveCount} />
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
    </TaskDialog>
  );
}

interface CountStepProps {
  count: CashCount;
  onChange: (count: CashCount) => void;
  busy: boolean;
  alert: React.ReactNode;
  onSave: () => Promise<void>;
}

/** Langkah 1. Sengaja tidak menerima angka shift apa pun. */
function CountStep({ count, onChange, busy, alert, onSave }: CountStepProps) {
  const { t } = useTranslation();
  const total = countTotal(count);
  return (
    <>
      <TaskBody>
        <CashCounter count={count} onChange={onChange} autoFocus />
        <CountedTotal total={total} />
        <p className={SHIFT_DIALOG.hint}>
          <EyeOff className="size-4 shrink-0" aria-hidden="true" />
          {t("shift.close.blind")}
        </p>
      </TaskBody>
      {alert}
      <TaskFoot className="grid-cols-1">
        <Button
          size="xl"
          onClick={() => void onSave()}
          disabled={total == null}
          busy={busy}
          busyLabel={t("shift.close.saving")}
        >
          {t("shift.close.save_count")}
        </Button>
      </TaskFoot>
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
  const toExplain = shift.difference_to_explain;
  const wantsNote = needsNote(toExplain);
  const difference = Math.round(shift.difference ?? 0) || 0;

  useEffect(() => {
    if (noteMissing) noteRef.current?.focus();
  }, [noteMissing]);

  return (
    <>
      <TaskBody>
        {shift.difference != null && <DifferenceBox difference={difference} />}
        {toExplain != null && wantsNote && Math.round(toExplain) !== difference && (
          <Note tone="warning">
            {t("shift.close.recounted", { amount: formatRupiah(Math.round(toExplain), { signed: true }) })}
          </Note>
        )}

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
          <Field>
            <Label htmlFor={`${ids}-note`} className="text-small font-medium">
              {t("shift.close.note")} <span className="text-danger-text">· {t("shift.close.required")}</span>
            </Label>
            <Textarea
              ref={noteRef}
              id={`${ids}-note`}
              rows={2}
              required
              maxLength={SHIFT_LIMITS.maxNote}
              value={note}
              onChange={(event) => onNote(event.target.value)}
              aria-invalid={noteMissing || undefined}
              aria-describedby={noteMissing ? `${ids}-note-error` : undefined}
            />
            {noteMissing && (
              <FieldError id={`${ids}-note-error`} role="alert" className="text-small">
                {t("shift.error.note_required")}
              </FieldError>
            )}
          </Field>
        )}
      </TaskBody>
      {alert}
      <TaskFoot className="grid-cols-2">
        <Button variant="outline" size="xl" onClick={onCountAgain} disabled={busy}>
          {t("shift.close.count_again")}
        </Button>
        <Button size="xl" onClick={() => void onClose()} busy={busy} busyLabel={t("shift.close.closing")}>
          {t("shift.close.submit")}
        </Button>
      </TaskFoot>
    </>
  );
}

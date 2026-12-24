"use client";

import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { InputGroup, InputGroupInput } from "@/app/components/ui/input-group";
import { Label } from "@/app/components/ui/label";
import { NativeSelect } from "@/app/components/ui/native-select";
import { Toggle } from "@/app/components/ui/toggle";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate, wibMinutes } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import {
  countTotal,
  EMPTY_COUNT,
  nextRupiah,
  OPENING_QUICK,
  parseRupiah,
  type ShiftFailure,
} from "@/app/lib/shift-cash";
import { SHIFT_DIALOG } from "@/app/lib/shift-ui";
import { ErrorNote } from "../Notes";
import { TaskBody, TaskDialog, TaskFoot } from "../TaskDialog";
import { CashCounter } from "./CashCounter";
import { CountedTotal } from "./shift-money";

export interface ShiftBranchOption {
  storeNbr: number;
  name: string;
}

interface OpenShiftDialogProps {
  cashierName: string | null;
  /** Cabang akun; admin dan pemilik bisa belum punya. */
  ownBranch: number | null;
  /** Admin dan pemilik menjual di cabang mana saja; kasir hanya di cabangnya. */
  canPickBranch: boolean;
  /** null selama daftar cabang belum ada. */
  branches: ShiftBranchOption[] | null;
  branchesFailed: boolean;
  onRetryBranches: () => void;
  /** Shift sebelumnya baru saja ditutup di layar ini. */
  justClosed: boolean;
  /** null kalau shift sudah terbuka; halaman lalu melepas dialog ini. */
  onOpen: (storeNbr: number, openingBalance: number) => Promise<ShiftFailure | null>;
  onBack: () => void;
  onLogout: () => void;
}

const MINUTE_MS = 60_000;

/** Jam "Mulai" ikut berjalan selama dialog dibiarkan terbuka. */
function useNowIso(): string {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date().toISOString()), MINUTE_MS / 4);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * "Buka shift" (papan "BukaShift"): cabang, jam mulai, dan kas awal di laci.
 * Tidak bisa dilewati, karena server menolak penjualan tanpa shift; Kembali dan
 * Esc keluar ke Beranda.
 */
export function OpenShiftDialog({
  cashierName,
  ownBranch,
  canPickBranch,
  branches,
  branchesFailed,
  onRetryBranches,
  justClosed,
  onOpen,
  onBack,
  onLogout,
}: OpenShiftDialogProps) {
  const { t, lang } = useTranslation();
  const ids = useId();
  const now = useNowIso();
  const [picked, setPicked] = useState(ownBranch);
  const [amount, setAmount] = useState("");
  const [counting, setCounting] = useState(false);
  const [count, setCount] = useState(EMPTY_COUNT);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ShiftFailure | null>(null);

  const storeNbr = canPickBranch ? picked : ownBranch;
  const opening = counting ? countTotal(count) : parseRupiah(amount);
  const branchName = branches?.find((branch) => branch.storeNbr === storeNbr)?.name ?? null;
  const noBranch = !canPickBranch && ownBranch == null;
  const ready = storeNbr != null && opening != null;

  const submit = async () => {
    if (storeNbr == null || opening == null || submitting) return;
    setSubmitting(true);
    setError(null);
    const failed = await onOpen(storeNbr, opening);
    setSubmitting(false);
    setError(failed);
  };

  const toggleCounting = () => {
    // Hasil hitungan pindah ke kolom total, supaya tidak perlu diketik lagi.
    if (counting && opening != null) setAmount(String(opening));
    setCounting(!counting);
  };

  return (
    <TaskDialog
      title={t("shift.open.title")}
      above={cashierName ? t("shift.open.hello", { name: cashierName }) : null}
      avatar={
        <span aria-hidden="true" className={SHIFT_DIALOG.avatar}>
          {cashierName?.charAt(0).toUpperCase() ?? "?"}
        </span>
      }
      closeLabel={t("shift.open.back")}
      back
      // Ketukan di luar kartu tidak boleh melempar kasir ke Beranda.
      locked
      onClose={onBack}
    >
      <TaskBody>
        {justClosed && (
          <p role="status" className={SHIFT_DIALOG.done}>
            {t("shift.open.closed")}
          </p>
        )}

        <dl className={SHIFT_DIALOG.facts}>
          <div className={SHIFT_DIALOG.factRow}>
            <dt className={SHIFT_DIALOG.factLabel}>{t("shift.open.branch")}</dt>
            <dd className={SHIFT_DIALOG.factValue}>
              {canPickBranch ? (
                <NativeSelect
                  label={t("shift.open.branch")}
                  labelHidden
                  value={storeNbr ?? ""}
                  disabled={branches == null}
                  onChange={(event) => setPicked(event.target.value ? Number(event.target.value) : null)}
                >
                  <option value="">{t("shift.open.choose_branch")}</option>
                  {branches?.map((branch) => (
                    <option key={branch.storeNbr} value={branch.storeNbr}>
                      {branch.name}
                    </option>
                  ))}
                </NativeSelect>
              ) : (
                (branchName ?? (ownBranch == null ? "—" : t("shell.branch.own", { nbr: ownBranch })))
              )}
            </dd>
          </div>
          <div className={SHIFT_DIALOG.factRow}>
            <dt className={SHIFT_DIALOG.factLabel}>{t("shift.open.starts")}</dt>
            <dd className={SHIFT_DIALOG.factValue}>
              {formatFactsDate(now, lang)} · {formatClock(wibMinutes(now), lang)}
            </dd>
          </div>
        </dl>

        {canPickBranch && branches == null && branchesFailed && (
          <ErrorNote onRetry={onRetryBranches}>{t("shift.open.branches_error")}</ErrorNote>
        )}

        {noBranch ? (
          <ErrorNote>{t("shift.open.no_branch")}</ErrorNote>
        ) : counting ? (
          <div>
            <p className={SHIFT_DIALOG.label}>{t("shift.open.amount")}</p>
            <CashCounter count={count} onChange={setCount} />
            <div className="mt-3">
              <CountedTotal total={opening} />
            </div>
            <div className={SHIFT_DIALOG.amountChips}>
              <Button variant="outline" onClick={toggleCounting}>
                {t("shift.open.type_total")}
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Label htmlFor={`${ids}-amount`}>{t("shift.open.amount")}</Label>
            <InputGroup className={SHIFT_DIALOG.amountField}>
              <span aria-hidden="true" className="text-title">
                Rp
              </span>
              <InputGroupInput
                data-autofocus
                id={`${ids}-amount`}
                inputMode="numeric"
                placeholder="0"
                value={opening == null ? "" : formatRupiah(opening, { noPrefix: true })}
                onChange={(event) => setAmount(nextRupiah(amount, event.target.value))}
                className="font-display text-display-lg font-extrabold"
              />
            </InputGroup>
            <div role="group" aria-label={t("shift.open.quick")} className={SHIFT_DIALOG.amountChips}>
              {OPENING_QUICK.map((value) => (
                <Toggle key={value} pressed={opening === value} onClick={() => setAmount(String(value))}>
                  {formatRupiah(value)}
                </Toggle>
              ))}
              <Button variant="outline" onClick={toggleCounting}>
                {t("shift.open.count_sheets")}
              </Button>
            </div>
          </div>
        )}
      </TaskBody>

      {error && <ErrorNote className="mt-3 shrink-0">{t(`shift.error.${error}`)}</ErrorNote>}

      <TaskFoot className="grid-cols-1 gap-1.5">
        <Button size="xl" onClick={() => void submit()} disabled={!ready || submitting}>
          {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
          {submitting ? t("shift.open.submitting") : t("shift.open.submit")}
        </Button>
        <Button variant="ghost" onClick={onLogout}>
          {cashierName ? t("shift.open.logout_name", { name: cashierName }) : t("shift.open.logout")}
        </Button>
      </TaskFoot>
    </TaskDialog>
  );
}

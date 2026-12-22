"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ChevronDown, ChevronLeft, Loader2 } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate, wibMinutes } from "@/app/lib/beranda-view";
import { Z } from "@/app/lib/elevation";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import {
  countTotal,
  EMPTY_COUNT,
  nextRupiah,
  OPENING_QUICK,
  parseRupiah,
  type ShiftFailure,
} from "@/app/lib/shift-cash";
import { SHIFT_DIALOG } from "@/app/lib/shift-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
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
  const contentRef = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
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
    <Dialog.Root open onOpenChange={(open) => { if (!open) onBack(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, SHIFT_DIALOG.overlay)} />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          // Ketukan di luar kartu tidak boleh melempar kasir ke Beranda.
          onPointerDownOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const typing = window.matchMedia("(pointer: fine)").matches;
            (typing && amountRef.current ? amountRef.current : contentRef.current)?.focus();
          }}
          className={cn(Z.modal, SHIFT_DIALOG.dialog)}
        >
          <div className={SHIFT_DIALOG.head}>
            <div className={SHIFT_DIALOG.greeting}>
              <span aria-hidden="true" className={SHIFT_DIALOG.avatar}>
                {cashierName?.charAt(0).toUpperCase() ?? "?"}
              </span>
              <div className="min-w-0">
                {cashierName && <p className={SHIFT_DIALOG.hello}>{t("shift.open.hello", { name: cashierName })}</p>}
                <Dialog.Title className={SHIFT_DIALOG.title}>{t("shift.open.title")}</Dialog.Title>
              </div>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label={t("shift.open.back")} className={SHIFT_DIALOG.close}>
                <ChevronLeft className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className={SHIFT_DIALOG.body}>
            {justClosed && (
              <p role="status" className={SHIFT_DIALOG.done}>
                {t("shift.open.closed")}
              </p>
            )}

            <dl className={SHIFT_DIALOG.facts}>
              <div className={SHIFT_DIALOG.factRow}>
                <dt className={SHIFT_DIALOG.factLabel}>
                  {canPickBranch ? (
                    <label htmlFor={`${ids}-branch`}>{t("shift.open.branch")}</label>
                  ) : (
                    t("shift.open.branch")
                  )}
                </dt>
                <dd className={SHIFT_DIALOG.factValue}>
                  {canPickBranch ? (
                    <span className={SHIFT_DIALOG.selectField}>
                      <select
                        id={`${ids}-branch`}
                        value={storeNbr ?? ""}
                        disabled={branches == null}
                        onChange={(event) => setPicked(event.target.value ? Number(event.target.value) : null)}
                        className={SHIFT_DIALOG.select}
                      >
                        <option value="">{t("shift.open.choose_branch")}</option>
                        {branches?.map((branch) => (
                          <option key={branch.storeNbr} value={branch.storeNbr}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className={SHIFT_DIALOG.selectIcon} aria-hidden="true" />
                    </span>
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
              <div role="alert" className={cn(KASIR.note.base, KASIR.note.danger)}>
                <span>{t("shift.open.branches_error")}</span>
                <button type="button" onClick={onRetryBranches} className={KASIR.note.action}>
                  {t("shift.open.retry")}
                </button>
              </div>
            )}

            {noBranch ? (
              <p role="alert" className={cn(KASIR.order.error, "m-0")}>
                {t("shift.open.no_branch")}
              </p>
            ) : counting ? (
              <div>
                <p className={SHIFT_DIALOG.label}>{t("shift.open.amount")}</p>
                <CashCounter count={count} onChange={setCount} />
                <div className="mt-3">
                  <CountedTotal total={opening} />
                </div>
                <div className={SHIFT_DIALOG.amountChips}>
                  <button
                    type="button"
                    onClick={toggleCounting}
                    className={cn(KASIR.search.chip, SHIFT_DIALOG.outlineChip)}
                  >
                    {t("shift.open.type_total")}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <label htmlFor={`${ids}-amount`} className={SHIFT_DIALOG.label}>
                  {t("shift.open.amount")}
                </label>
                <span className={SHIFT_DIALOG.amountField}>
                  <span aria-hidden="true" className={SHIFT_DIALOG.amountPrefix}>
                    Rp
                  </span>
                  <input
                    ref={amountRef}
                    id={`${ids}-amount`}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    value={opening == null ? "" : formatRupiah(opening, { noPrefix: true })}
                    onChange={(event) => setAmount(nextRupiah(amount, event.target.value))}
                    className={SHIFT_DIALOG.amountInput}
                  />
                </span>
                <div role="group" aria-label={t("shift.open.quick")} className={SHIFT_DIALOG.amountChips}>
                  {OPENING_QUICK.map((value) => {
                    const active = opening === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setAmount(String(value))}
                        className={cn(KASIR.search.chip, active ? KASIR.search.chipActive : KASIR.search.chipInactive)}
                      >
                        {formatRupiah(value)}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={toggleCounting}
                    className={cn(KASIR.search.chip, SHIFT_DIALOG.outlineChip)}
                  >
                    {t("shift.open.count_sheets")}
                  </button>
                </div>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className={cn(KASIR.order.error, SHIFT_DIALOG.error)}>
              {t(`shift.error.${error}`)}
            </p>
          )}

          <div className={SHIFT_DIALOG.footStack}>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!ready || submitting}
              className={SHIFT_DIALOG.submit}
            >
              {submitting && <Loader2 className={cn(SIZE.iconMd, "animate-spin")} aria-hidden="true" />}
              {submitting ? t("shift.open.submitting") : t("shift.open.submit")}
            </button>
            <button type="button" onClick={onLogout} className={SHIFT_DIALOG.textButton}>
              {cashierName ? t("shift.open.logout_name", { name: cashierName }) : t("shift.open.logout")}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

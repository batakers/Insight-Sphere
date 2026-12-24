"use client";

import { useRef, type KeyboardEvent } from "react";
import { Input } from "@/app/components/ui/input";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { DENOMINATIONS, nextRupiah, nextSheets, parseRupiah, type CashCount } from "@/app/lib/shift-cash";
import { SHIFT_DIALOG } from "@/app/lib/shift-ui";
import { cn } from "@/app/lib/utils";

interface CashCounterProps {
  count: CashCount;
  onChange: (count: CashCount) => void;
  /** Kolom pertama mendapat fokus saat dialog dibuka. */
  autoFocus?: boolean;
}

/**
 * Hitungan uang per pecahan, dipakai saat buka dan tutup shift. Enter pindah ke
 * kolom berikutnya; tidak pernah menyimpan, karena Enter bisa datang dari
 * scanner barcode.
 */
export function CashCounter({ count, onChange, autoFocus = false }: CashCounterProps) {
  const { t } = useTranslation();
  const groupRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const inputs = [...(groupRef.current?.querySelectorAll("input") ?? [])];
    inputs[inputs.indexOf(event.currentTarget) + 1]?.focus();
  };
  const coins = parseRupiah(count.coins);

  return (
    <div ref={groupRef} role="group" aria-label={t("shift.count.group")}>
      {DENOMINATIONS.map((value, index) => {
        const typed = count.sheets[value] ?? "";
        const label = formatRupiah(value);
        const subtotal = value * Number(typed);
        return (
          <div key={value} className={SHIFT_DIALOG.countRow}>
            <span>{label}</span>
            <Input
              data-autofocus={autoFocus && index === 0 ? true : undefined}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="next"
              placeholder="0"
              aria-label={t("shift.count.sheets", { value: label })}
              value={typed}
              onChange={(event) =>
                onChange({ ...count, sheets: { ...count.sheets, [value]: nextSheets(typed, event.target.value) } })
              }
              onKeyDown={onKeyDown}
              className="px-2 text-center tabular-nums"
            />
            <span className={cn(SHIFT_DIALOG.countSubtotal, subtotal === 0 && SHIFT_DIALOG.countSubtotalEmpty)}>
              {formatRupiah(subtotal)}
            </span>
          </div>
        );
      })}
      <div className={SHIFT_DIALOG.countRow}>
        <span>{t("shift.count.coins")}</span>
        <Input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={formatRupiah(0)}
          aria-label={t("shift.count.coins_label")}
          value={coins == null ? "" : formatRupiah(coins)}
          onChange={(event) => onChange({ ...count, coins: nextRupiah(count.coins, event.target.value) })}
          onKeyDown={onKeyDown}
          className="col-span-2 text-right tabular-nums"
        />
      </div>
    </div>
  );
}

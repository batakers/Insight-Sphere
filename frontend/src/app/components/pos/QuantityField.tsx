"use client";

import { useState } from "react";
import { Input } from "@/app/components/ui/input";
import { useTranslation } from "@/app/i18n";

/** Sama dengan batas server untuk satu baris penjualan. */
const MAX_QUANTITY = 1_000_000;

interface QuantityFieldProps {
  name: string;
  quantity: number;
  onChange: (quantity: number) => void;
}

/**
 * Jumlah yang bisa diketik, untuk layanan seperti fotokopi 120 lembar. Kolom
 * yang dikosongkan kembali ke jumlah terakhir saat ditinggalkan.
 */
export function QuantityField({ name, quantity, onChange }: QuantityFieldProps) {
  const { t } = useTranslation();
  const [empty, setEmpty] = useState(false);
  return (
    <Input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      enterKeyHint="done"
      value={empty ? "" : quantity}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        const typed = Math.min(Number(event.target.value.replace(/\D/g, "")), MAX_QUANTITY);
        setEmpty(typed === 0);
        if (typed > 0) onChange(typed);
      }}
      onBlur={() => setEmpty(false)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      aria-label={t("kasir.product.quantity", { name })}
      className="w-16 px-1 text-center font-medium tabular-nums"
    />
  );
}

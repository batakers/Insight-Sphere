"use client";

import { useId, useState } from "react";
import { Search, X } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import type { PromoChoice } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

const MAX_SHOWN = 8;

interface TargetPickerProps {
  /** null while loading. */
  options: { id: string; label: string; price?: number }[] | null;
  chosen: readonly PromoChoice[];
  onChange: (chosen: PromoChoice[]) => void;
  error?: string;
}

/** Chosen items as chips, and a search that offers the rest. */
export function TargetPicker({ options, chosen, onChange, error }: TargetPickerProps) {
  const { t } = useTranslation();
  const errorId = useId();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const taken = new Set(chosen.map((choice) => choice.id));
  const matches = (options ?? []).filter((option) => !taken.has(option.id) && option.label.toLowerCase().includes(q));

  return (
    <div className="flex flex-col gap-2">
      {chosen.length > 0 ? (
        <ul className={PROMO.chips}>
          {chosen.map((choice) => (
            <li key={choice.id} className={PROMO.chip}>
              <span className="truncate">{choice.label}</span>
              <button
                type="button"
                onClick={() => onChange(chosen.filter((other) => other.id !== choice.id))}
                aria-label={t("promo.form.remove", { name: choice.label })}
                className={PROMO.chipRemove}
              >
                <X className={SIZE.iconSm} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={PROMO.filters}>
        <label className={cn(PROMO.pickerSearch)}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("promo.form.search")}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder={options ? t("promo.form.search") : t("promo.loading")}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={PROMO.searchInput}
          />
        </label>
      </div>
      {options && matches.length === 0 && q ? <p className={PROMO.fieldHelp}>{t("promo.form.no_match")}</p> : null}
      {matches.length > 0 && (q || chosen.length === 0) ? (
        <ul className={PROMO.options}>
          {matches.slice(0, MAX_SHOWN).map((option) => (
            <li key={option.id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...chosen, { id: option.id, label: option.label }]);
                  setQuery("");
                }}
                className={PROMO.option}
              >
                <span className="min-w-0">{option.label}</span>
                {option.price === undefined ? null : (
                  <span className={PROMO.optionPrice}>{formatRupiah(option.price)}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p id={errorId} className={PROMO.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

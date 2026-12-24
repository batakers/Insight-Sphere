"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/app/components/ui/command";
import { FieldDescription, FieldError } from "@/app/components/ui/field";
import { SearchInput } from "@/app/components/ui/search-input";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import type { PromoChoice } from "@/app/lib/promo-view";
import { PROMO } from "@/app/lib/promo-ui";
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

  const offering = matches.length > 0 && (q !== "" || chosen.length === 0);

  return (
    <Command shouldFilter={false} label={t("promo.form.search")} className="gap-2">
      {chosen.length > 0 ? (
        <ul className={PROMO.chips}>
          {chosen.map((choice) => (
            <li key={choice.id} className={PROMO.chip}>
              <span className="truncate">{choice.label}</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onChange(chosen.filter((other) => other.id !== choice.id))}
                aria-label={t("promo.form.remove", { name: choice.label })}
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <CommandInput value={query} onValueChange={setQuery}>
        <SearchInput
          label={t("promo.form.search")}
          placeholder={options ? t("promo.form.search") : t("promo.loading")}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </CommandInput>
      {options && matches.length === 0 && q ? <FieldDescription>{t("promo.form.no_match")}</FieldDescription> : null}
      {/* Always there, because the field points to it. */}
      <CommandList label={t("promo.form.search")} className={cn(PROMO.options, !offering && "hidden")}>
        {(offering ? matches.slice(0, MAX_SHOWN) : []).map((option) => (
          <CommandItem
            key={option.id}
            value={option.id}
            onSelect={() => {
              onChange([...chosen, { id: option.id, label: option.label }]);
              setQuery("");
            }}
            className="justify-between rounded-lg px-3"
          >
            <span className="min-w-0">{option.label}</span>
            {option.price === undefined ? null : (
              <span className={PROMO.optionPrice}>{formatRupiah(option.price)}</span>
            )}
          </CommandItem>
        ))}
      </CommandList>
      {error ? (
        <FieldError id={errorId}>{error}</FieldError>
      ) : null}
    </Command>
  );
}

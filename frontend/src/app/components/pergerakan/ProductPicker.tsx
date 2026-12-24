"use client";

import { useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Command, CommandInput, CommandItem, CommandList } from "@/app/components/ui/command";
import { Field, FieldDescription, FieldNote } from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import type { StockMatrixResponse } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { GERAK_RULES, productMatches, type ProductChoice } from "@/app/lib/pergerakan-view";
import { cn } from "@/app/lib/utils";

interface ProductPickerProps {
  id: string;
  matrix: StockMatrixResponse;
  value: string | null;
  error: string | null;
  onPick: (productId: string) => void;
}

function Thumb({ product }: { product: ProductChoice }) {
  return product.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- product photos are arbitrary external URLs
    <img src={product.imageUrl} alt="" loading="lazy" className={GERAK.thumb} />
  ) : (
    <span aria-hidden="true" className={GERAK.thumb} />
  );
}

function NameAndSku({ product }: { product: ProductChoice }) {
  return (
    <span className="min-w-0 flex-1">
      <span className={GERAK.product}>{product.name}</span>
      <span className={GERAK.sku}>{product.sku}</span>
    </span>
  );
}

/** "Barang": search by name or SKU, then one row with the chosen product; pressing it searches again. */
export function ProductPicker({ id, matrix, value, error, onPick }: ProductPickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  // The search field and the chosen row replace each other, so the focus follows.
  const moveFocus = useRef(false);
  const takeFocus = (node: HTMLElement | null) => {
    if (!node || !moveFocus.current) return;
    moveFocus.current = false;
    node.focus();
  };

  // The label belongs to whichever of the two is there; the field has the id cmdk gave it.
  const [inputId, setInputId] = useState("");
  const fieldRef = (node: HTMLInputElement | null) => {
    if (node) setInputId(node.id);
    takeFocus(node);
  };

  const chosen = value == null ? undefined : productMatches(matrix, "").find((product) => product.id === value);
  if (chosen && !searching) {
    return (
      <Field>
        <Label htmlFor={id}>{t("gerak.form.product")}</Label>
        <button
          ref={takeFocus}
          id={id}
          type="button"
          aria-label={t("gerak.form.product_change", { name: chosen.name })}
          onClick={() => {
            moveFocus.current = true;
            setQuery("");
            setSearching(true);
          }}
          className={GERAK.picked}
        >
          <Thumb product={chosen} />
          <NameAndSku product={chosen} />
          <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
        </button>
      </Field>
    );
  }

  const matches = productMatches(matrix, query);
  const more = matches.length - GERAK_RULES.maxMatches;
  return (
    <Command shouldFilter={false} label={t("gerak.form.product")}>
      <Label htmlFor={inputId}>{t("gerak.form.product")}</Label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-strong"
          aria-hidden="true"
        />
        <CommandInput value={query} onValueChange={setQuery}>
          <Input
            ref={fieldRef}
            type="search"
            placeholder={t("gerak.form.product_search")}
            enterKeyHint="search"
            autoCapitalize="none"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-note` : undefined}
            className="pl-10"
          />
        </CommandInput>
      </div>
      <FieldNote id={id} error={error} />
      {matches.length === 0 ? <FieldDescription>{t("gerak.form.no_match")}</FieldDescription> : null}
      <CommandList label={t("gerak.form.matches")} className={cn(GERAK.matches, matches.length === 0 && "hidden")}>
        {matches.slice(0, GERAK_RULES.maxMatches).map((product) => (
          <CommandItem
            key={product.id}
            value={product.id}
            onSelect={() => {
              moveFocus.current = true;
              setSearching(false);
              onPick(product.id);
            }}
          >
            <NameAndSku product={product} />
          </CommandItem>
        ))}
      </CommandList>
      {more > 0 ? (
        <FieldDescription>{t("gerak.form.more_matches", { count: formatNumber(more) })}</FieldDescription>
      ) : null}
    </Command>
  );
}

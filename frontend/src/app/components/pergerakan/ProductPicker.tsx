"use client";

import { useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { FieldNote } from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import type { StockMatrixResponse } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import { GERAK_RULES, productMatches, type ProductChoice } from "@/app/lib/pergerakan-view";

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

  const chosen = value == null ? undefined : productMatches(matrix, "").find((product) => product.id === value);
  if (chosen && !searching) {
    return (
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
    );
  }

  const matches = productMatches(matrix, query);
  const more = matches.length - GERAK_RULES.maxMatches;
  return (
    <div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-strong"
          aria-hidden="true"
        />
        <Input
          ref={takeFocus}
          id={id}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter in this field searches; it must not send the form.
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder={t("gerak.form.product_search")}
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-note` : undefined}
          className="pl-10"
        />
      </div>
      <FieldNote id={id} error={error} />
      <ul aria-label={t("gerak.form.matches")} className={GERAK.matches}>
        {matches.slice(0, GERAK_RULES.maxMatches).map((product) => (
          <li key={product.id}>
            <button
              type="button"
              onClick={() => {
                moveFocus.current = true;
                setSearching(false);
                onPick(product.id);
              }}
              className={GERAK.match}
            >
              <NameAndSku product={product} />
            </button>
          </li>
        ))}
        {matches.length === 0 ? <li className={GERAK.matchesMore}>{t("gerak.form.no_match")}</li> : null}
        {more > 0 ? (
          <li className={GERAK.matchesMore}>{t("gerak.form.more_matches", { count: formatNumber(more) })}</li>
        ) : null}
      </ul>
    </div>
  );
}

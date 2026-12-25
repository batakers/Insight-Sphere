"use client";

import { memo, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { RevealGroup } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { SearchInput } from "@/app/components/ui/search-input";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { OPNAME } from "@/app/lib/opname-ui";
import { filterLines, parseCount, sheetProgress, type CountLine } from "@/app/lib/opname-view";
import { cn } from "@/app/lib/utils";
import { LIST_CARD } from "../ListCard";
import { EmptyNote } from "../Notes";

interface CountRowProps {
  line: CountLine;
  invalid: boolean;
  onCount: (productId: string, counted: string) => void;
}

/** One item: only this row redraws while its number is typed. */
const CountRow = memo(function CountRow({ line, invalid, onCount }: CountRowProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <li className={OPNAME.row}>
      <Label htmlFor={id} className={cn("mb-0 text-text-primary", OPNAME.rowText)}>
        {line.name}
        <span className={OPNAME.sku}>{line.sku}</span>
        {line.recount ? (
          <Badge variant="warning" className="mt-1">
            {t("opname.sheet.recount")}
          </Badge>
        ) : null}
      </Label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        enterKeyHint="next"
        autoComplete="off"
        maxLength={9}
        value={line.counted}
        onChange={(event) => onCount(line.productId, event.target.value)}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        className={OPNAME.countInput}
      />
      <span className={OPNAME.unit}>{line.unit}</span>
      {invalid ? (
        <p id={`${id}-error`} className={OPNAME.rowError}>
          {t("opname.sheet.invalid")}
        </p>
      ) : null}
    </li>
  );
});

interface OpnameSheetProps {
  lines: readonly CountLine[];
  onCount: (productId: string, counted: string) => void;
  onReview: () => void;
  onDiscard: () => void;
}

/**
 * The count sheet. It never shows the system stock: whoever counts would
 * otherwise write down the number they expect (SPEC 4.6).
 */
export function OpnameSheet({ lines, onCount, onReview, onDiscard }: OpnameSheetProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [closing, setClosing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const progress = sheetProgress(lines);
  const shown = filterLines(lines, query);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (progress.invalid.length === 0) {
      if (progress.counted > 0) onReview();
      return;
    }
    // The wrong number may be hidden by the search.
    setShowErrors(true);
    setQuery("");
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus());
  };
  /** Enter goes to the next item instead of ending the count. */
  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    const inputs = [...event.currentTarget.querySelectorAll("input")];
    inputs[inputs.indexOf(event.target) + 1]?.focus();
  };

  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit} className={OPNAME.column}>
      <div className={OPNAME.filters}>
        <SearchInput
          label={t("opname.sheet.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          className="md:max-w-72"
        />
      </div>

      <RevealGroup>
        <Card aria-label={t("opname.sheet.label")} className={LIST_CARD}>
          <CardContent>
            {shown.length === 0 ? (
              <EmptyNote
                title={t("gerak.form.no_match")}
                action={{ label: t("common.clear_filters"), onClick: () => setQuery("") }}
              />
            ) : (
              <ul onKeyDown={handleKeyDown} className={OPNAME.rows}>
                {shown.map((line) => (
                  <CountRow
                    key={line.productId}
                    line={line}
                    invalid={showErrors && line.counted.trim() !== "" && parseCount(line.counted) == null}
                    onCount={onCount}
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </RevealGroup>

      <div data-sticky-bar className={OPNAME.bar}>
        {closing ? (
          <>
            <p role="alert" className={OPNAME.progress}>
              {t("opname.discard.text", { count: formatNumber(progress.counted + progress.invalid.length) })}
            </p>
            {/* First, where "Tutup lembar" was: a double tap must not throw the counts away. */}
            <Button variant="outline" onClick={() => setClosing(false)}>
              {t("opname.discard.keep")}
            </Button>
            <Button variant="outline" onClick={onDiscard} className="text-danger-text">
              {t("opname.discard.confirm")}
            </Button>
          </>
        ) : (
          <>
            <p role="status" className={OPNAME.progress}>
              {t("opname.sheet.progress", {
                counted: formatNumber(progress.counted),
                total: formatNumber(progress.total),
              })}
            </p>
            <Button
              variant="outline"
              onClick={() => (progress.counted + progress.invalid.length > 0 ? setClosing(true) : onDiscard())}
            >
              {t("opname.sheet.close")}
            </Button>
            <Button type="submit" size="lg" disabled={progress.counted + progress.invalid.length === 0}>
              {t("opname.sheet.review")}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

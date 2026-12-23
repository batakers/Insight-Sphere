"use client";

import { memo, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { OPNAME } from "@/app/lib/opname-ui";
import { filterLines, parseCount, sheetProgress, type CountLine } from "@/app/lib/opname-view";
import { cn } from "@/app/lib/utils";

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
      <label htmlFor={id} className={OPNAME.rowText}>
        {line.name}
        <span className={OPNAME.sku}>{line.sku}</span>
        {line.recount ? <span className={OPNAME.recount}>{t("opname.sheet.recount")}</span> : null}
      </label>
      <input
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
        <label className={OPNAME.search}>
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t("opname.sheet.search")}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder={t("opname.sheet.search")}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={OPNAME.searchInput}
          />
        </label>
      </div>

      <section aria-label={t("opname.sheet.label")} className={OPNAME.card}>
        {shown.length === 0 ? (
          <p role="status" className={OPNAME.empty}>
            {t("gerak.form.no_match")}
          </p>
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
      </section>

      <div className={OPNAME.bar}>
        {closing ? (
          <>
            <p role="alert" className={`${OPNAME.progress} m-0`}>
              {t("opname.discard.text", { count: formatNumber(progress.counted + progress.invalid.length) })}
            </p>
            {/* First, where "Tutup lembar" was: a double tap must not throw the counts away. */}
            <button type="button" onClick={() => setClosing(false)} className={OPNAME.outlineButton}>
              {t("opname.discard.keep")}
            </button>
            <button type="button" onClick={onDiscard} className={cn(OPNAME.outlineButton, OPNAME.dangerText)}>
              {t("opname.discard.confirm")}
            </button>
          </>
        ) : (
          <>
            <p role="status" className={`${OPNAME.progress} m-0`}>
              {t("opname.sheet.progress", {
                counted: formatNumber(progress.counted),
                total: formatNumber(progress.total),
              })}
            </p>
            <button
              type="button"
              onClick={() => (progress.counted + progress.invalid.length > 0 ? setClosing(true) : onDiscard())}
              className={OPNAME.outlineButton}
            >
              {t("opname.sheet.close")}
            </button>
            <button
              type="submit"
              disabled={progress.counted + progress.invalid.length === 0}
              className={OPNAME.primaryButton}
            >
              {t("opname.sheet.review")}
            </button>
          </>
        )}
      </div>
    </form>
  );
}

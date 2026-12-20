"use client";

import { Download, X } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { ExportFormat, ExportPeriod, ExportType } from "@/app/lib/reporting-client";

export interface DownloadHistoryRow {
  id: string;
  format: ExportFormat;
  /** "Penjualan · 18 Nov – 18 Des". */
  title: string;
  /** "1.234 baris · Jum, 18 Des 08.12". */
  detail: string;
}

export interface DownloadPanelProps {
  types: { type: ExportType; label: string; description: string }[];
  selectedType: ExportType;
  onTypeChange: (type: ExportType) => void;
  /** `label` is the number of days ("30"); the unit is in `labels.range`, `ariaLabel` says both. */
  periods: { period: ExportPeriod; label: string; ariaLabel: string }[];
  selectedPeriod: ExportPeriod;
  onPeriodChange: (period: ExportPeriod) => void;
  format: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  /** The real export window, e.g. "18 Nov – 18 Des 2026". */
  rangeText: string;
  branchText: string;
  busy: boolean;
  /** Shown only after the server returned the file, or when it failed. */
  status: { kind: "done" | "error"; text: string } | null;
  onDownload: () => void;
  onClose: () => void;
  /** null while loading. */
  history: DownloadHistoryRow[] | null;
  historyError: string | null;
  labels: {
    title: string;
    subtitle: string;
    close: string;
    type: string;
    range: string;
    period: string;
    branch: string;
    format: string;
    xlsx: string;
    submit: string;
    busy: string;
    history: string;
    historyEmpty: string;
  };
}

const segButton = (pressed: boolean) =>
  cn(
    T.small,
    "pressable min-h-11 flex-1 rounded-full px-3.5 whitespace-nowrap",
    pressed
      ? "bg-bg-panel text-text-primary shadow-[0_0_0_1px_var(--ritma-border-control)]"
      : "bg-transparent text-text-strong hover:text-text-primary",
  );

/**
 * Unduh laporan (right panel on wide screens, below the report otherwise).
 * Files come from `POST /reporting/export`, which takes the last 7, 30, 90, or
 * 365 days including today, so the panel names that exact range instead of
 * pretending to follow the page's calendar period. The range buttons show only
 * the number (the unit is in the group label), so four fit on a 375 px phone
 * in both languages. The branch follows the page.
 * Success shows only after the server returned the file. Past exports are not
 * stored on the server, so the history lists them without a download button.
 */
export function DownloadPanel({
  types,
  selectedType,
  onTypeChange,
  periods,
  selectedPeriod,
  onPeriodChange,
  format,
  onFormatChange,
  rangeText,
  branchText,
  busy,
  status,
  onDownload,
  onClose,
  history,
  historyError,
  labels,
}: DownloadPanelProps) {
  return (
    <aside
      aria-labelledby="lap-dl-title"
      className="box-border flex min-w-0 flex-col gap-4 rounded-3xl border border-border-panel bg-bg-panel p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h2 id="lap-dl-title" className={cn(T.title, "m-0 text-text-primary")}>{labels.title}</h2>
          <p className={cn(T.small, "m-0 mt-1 text-text-secondary")}>{labels.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={labels.close}
          className="pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-bg-muted text-action-ink"
        >
          <X className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className={cn(T.caption, "mb-2 p-0 text-text-strong")}>{labels.type}</legend>
        {types.map((item) => {
          const checked = item.type === selectedType;
          return (
            <label
              key={item.type}
              className={cn(
                "pressable flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border bg-bg-panel px-3.5 py-2",
                checked ? "border-2 border-action-ink" : "border-border-control",
              )}
            >
              <input
                type="radio"
                name="lap-export-type"
                value={item.type}
                checked={checked}
                onChange={() => onTypeChange(item.type)}
                className="m-0 size-4.5 shrink-0 accent-action-ink"
              />
              <span className={cn(T.body, "min-w-0 text-text-primary")}>
                {item.label}
                <span className={cn(T.caption, "block text-text-secondary")}>{item.description}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div role="group" aria-labelledby="lap-dl-range">
        <p id="lap-dl-range" className={cn(T.caption, "m-0 mb-1.5 text-text-strong")}>{labels.range}</p>
        <div className="flex gap-1 rounded-full bg-bg-muted p-1">
          {periods.map((item) => (
            <button
              key={item.period}
              type="button"
              aria-pressed={item.period === selectedPeriod}
              aria-label={item.ariaLabel}
              onClick={() => onPeriodChange(item.period)}
              className={segButton(item.period === selectedPeriod)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <dl className={cn(T.body, "m-0 flex flex-col gap-1.5 rounded-2xl border border-border-panel px-3.5 py-3")}>
        <div className="flex justify-between gap-2">
          <dt className="text-text-secondary">{labels.period}</dt>
          <dd className="m-0 text-right tabular-nums text-text-primary">{rangeText}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-text-secondary">{labels.branch}</dt>
          <dd className="m-0 text-right text-text-primary">{branchText}</dd>
        </div>
      </dl>

      <div role="group" aria-labelledby="lap-dl-format">
        <p id="lap-dl-format" className={cn(T.caption, "m-0 mb-1.5 text-text-strong")}>{labels.format}</p>
        <div className="flex gap-1 rounded-full bg-bg-muted p-1">
          {(["CSV", "XLSX"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === format}
              onClick={() => onFormatChange(item)}
              className={segButton(item === format)}
            >
              {item === "XLSX" ? labels.xlsx : item}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onDownload}
        disabled={busy}
        className={cn(
          T.bodyEmphasis,
          "pressable flex min-h-11.5 w-full items-center justify-center gap-1.5 rounded-full bg-action-ink px-4.5 text-on-ink disabled:cursor-wait disabled:opacity-60",
        )}
      >
        <Download className="size-4" strokeWidth={1.8} aria-hidden="true" />
        {busy ? labels.busy : labels.submit}
      </button>
      <p
        role="status"
        className={cn(
          T.small,
          "m-0 -mt-2 min-h-5",
          status?.kind === "error" ? "text-danger-text" : "text-text-secondary",
        )}
      >
        {status?.text}
      </p>

      <div>
        <p className={cn(T.caption, "m-0 text-text-strong")}>{labels.history}</p>
        {historyError ? (
          <p className={cn(T.small, "m-0 mt-2 text-danger-text")}>{historyError}</p>
        ) : history === null ? (
          <div aria-hidden="true" className="mt-2 flex flex-col gap-2">
            <span className="block h-9 animate-pulse rounded-xl bg-bg-muted" />
            <span className="block h-9 animate-pulse rounded-xl bg-bg-muted" />
          </div>
        ) : history.length === 0 ? (
          <p className={cn(T.small, "m-0 mt-2 text-text-secondary")}>{labels.historyEmpty}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {history.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-b border-border-divider py-2.5 last:border-b-0">
                <span
                  aria-hidden="true"
                  className={cn(T.micro, "flex size-9 shrink-0 items-center justify-center rounded-xl bg-bg-muted text-action-ink")}
                >
                  {item.format}
                </span>
                <span className={cn(T.body, "min-w-0 flex-1 text-text-primary")}>
                  {item.title}
                  <span className={cn(T.caption, "block tabular-nums text-text-secondary")}>
                    <span className="sr-only">{item.format} · </span>
                    {item.detail}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

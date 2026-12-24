"use client";

import { Download, X } from "lucide-react";
import { RevealGroup, RevealRow } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/app/components/ui/radio-group";
import { Skeleton } from "@/app/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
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
    <RevealGroup>
      <Card aria-labelledby="lap-dl-title" className="flex flex-col gap-4">
        <CardContent className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <h2 id="lap-dl-title" className={cn(T.title, "m-0 text-text-primary")}>{labels.title}</h2>
            <p className={cn(T.small, "m-0 mt-1 text-text-secondary")}>{labels.subtitle}</p>
          </div>
          <Button variant="secondary" size="icon" onClick={onClose} aria-label={labels.close}>
            <X aria-hidden="true" />
          </Button>
        </CardContent>

        <CardContent>
          <p id="lap-dl-type" className={cn(T.caption, "m-0 mb-2 text-text-strong")}>{labels.type}</p>
          <RadioGroup
            aria-labelledby="lap-dl-type"
            value={selectedType}
            onValueChange={(type) => onTypeChange(type as ExportType)}
          >
            {types.map((item) => (
              <label
                key={item.type}
                className={cn(
                  "pressable flex min-h-14 items-center gap-3 rounded-2xl border border-border-control bg-bg-panel px-3.5 py-2",
                  "has-data-checked:border-action-ink has-data-checked:ring-1 has-data-checked:ring-action-ink",
                )}
              >
                <RadioGroupItem value={item.type} />
                <span className={cn(T.body, "min-w-0 text-text-primary")}>
                  {item.label}
                  <span className={cn(T.caption, "block text-text-secondary")}>{item.description}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </CardContent>

        <CardContent>
          <p id="lap-dl-range" className={cn(T.caption, "m-0 mb-1.5 text-text-strong")}>{labels.range}</p>
          <ToggleGroup aria-labelledby="lap-dl-range" value={selectedPeriod} onValueChange={onPeriodChange}>
            {periods.map((item) => (
              <ToggleGroupItem key={item.period} value={item.period} aria-label={item.ariaLabel}>
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </CardContent>

        <CardContent>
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
        </CardContent>

        <CardContent>
          <p id="lap-dl-format" className={cn(T.caption, "m-0 mb-1.5 text-text-strong")}>{labels.format}</p>
          <ToggleGroup aria-labelledby="lap-dl-format" value={format} onValueChange={onFormatChange}>
            <ToggleGroupItem value="CSV">CSV</ToggleGroupItem>
            <ToggleGroupItem value="XLSX">{labels.xlsx}</ToggleGroupItem>
          </ToggleGroup>
        </CardContent>

        <CardContent>
          <Button size="lg" onClick={onDownload} disabled={busy} className="w-full">
            <Download aria-hidden="true" />
            {busy ? labels.busy : labels.submit}
          </Button>
          <p
            role="status"
            className={cn(
              T.small,
              "m-0 mt-2 min-h-5",
              status?.kind === "error" ? "text-danger-text" : "text-text-secondary",
            )}
          >
            {status?.text}
          </p>
        </CardContent>

        <CardContent>
          <p className={cn(T.caption, "m-0 text-text-strong")}>{labels.history}</p>
          {historyError ? (
            <p className={cn(T.small, "m-0 mt-2 text-danger-text")}>{historyError}</p>
          ) : history === null ? (
            <div aria-hidden="true" className="mt-2 flex flex-col gap-2">
              <Skeleton className="h-9 rounded-xl" />
              <Skeleton className="h-9 rounded-xl" />
            </div>
          ) : history.length === 0 ? (
            <p className={cn(T.small, "m-0 mt-2 text-text-secondary")}>{labels.historyEmpty}</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {history.map((item) => (
                <RevealRow key={item.id} className="flex items-center gap-3 border-b border-border-divider py-2.5 last:border-b-0">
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
                </RevealRow>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </RevealGroup>
  );
}

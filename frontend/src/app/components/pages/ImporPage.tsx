"use client";

/**
 * Impor barang dari Excel (SPEC 4.6, Tahap 3): download the template, upload it,
 * see what every row will do, then save. The same file is sent twice, once to
 * check and once to save. Only new items are added; rows with a problem can be
 * downloaded, corrected, and uploaded again.
 */
import { useState, type ChangeEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Upload } from "lucide-react";
import { RevealGroup, RevealTitle } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { useImpor } from "@/app/hooks/useImpor";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { fileProblem, firstTab, importCounts, IMPOR_RULES, type ImportFailure } from "@/app/lib/impor-view";
import {
  downloadFailedImportRows,
  downloadImportTemplate,
  type ImportRowStatus,
  type ProductImportReport,
} from "@/app/lib/inventory-client";
import { OPNAME } from "@/app/lib/opname-ui";
import { saveBlobAsFile } from "@/app/lib/reporting-client";
import { cn } from "@/app/lib/utils";
import { ImporRows } from "../impor/ImporRows";
import { ErrorNote, SavedNote } from "../Notes";
import { ShiftNote } from "../shift-kas/ShiftStates";

export function ImporPage() {
  const { t } = useTranslation();
  const send = useImpor();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ProductImportReport | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [tab, setTab] = useState<ImportRowStatus>("new");
  const [page, setPage] = useState(1);

  const counts = report ? importCounts(report.rows) : null;
  const isSaved = report?.job_id != null;

  const showReport = (next: ProductImportReport, nextTab: ImportRowStatus) => {
    setReport(next);
    setTab(nextTab);
    setPage(1);
  };

  const handlePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    // The same file can be picked again after it was corrected.
    event.target.value = "";
    if (!picked || busy) return;
    setFailure(null);
    setReport(null);
    setFile(picked);
    const problem = fileProblem(picked);
    if (problem) {
      setFailure({ code: problem, columns: [] });
      return;
    }
    setBusy("check");
    const result = await send(picked, false);
    setBusy(null);
    if (result.ok) showReport(result.report, firstTab(importCounts(result.report.rows)));
    else setFailure(result.failure);
  };

  const handleSave = async () => {
    if (!file || busy) return;
    setFailure(null);
    setBusy("save");
    const result = await send(file, true);
    setBusy(null);
    if (result.ok) showReport(result.report, "new");
    else setFailure(result.failure);
  };

  const download = async (getFile: () => Promise<Blob>, name: string) => {
    setDownloadFailed(false);
    try {
      saveBlobAsFile(await getFile(), name);
    } catch {
      setDownloadFailed(true);
    }
  };

  return (
    <div className={OPNAME.page}>
      <div className={OPNAME.column}>
        <div className={OPNAME.header}>
          <div className="min-w-0">
            <RevealTitle text={t("impor.title")} className={OPNAME.title} />
            {file && !failure ? <p className={OPNAME.facts}>{file.name}</p> : null}
          </div>
          <Button asChild variant="outline">
            <Link href="/inventaris">
              <ArrowLeft aria-hidden="true" />
              {t("inventaris.title")}
            </Link>
          </Button>
        </div>

        {isSaved && report ? (
          <SavedNote className={OPNAME.message}>{t("impor.saved", { count: formatNumber(report.saved) })}</SavedNote>
        ) : null}

        <RevealGroup>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <p className={OPNAME.help}>
                {isSaved && counts && counts.error > 0
                  ? t("impor.failed.help", { count: formatNumber(counts.error) })
                  : t("impor.help")}
              </p>
              <div className="flex flex-wrap gap-2">
                {isSaved && report?.job_id && counts && counts.error > 0 ? (
                  <Button
                    variant="outline"
                    onClick={() => void download(() => downloadFailedImportRows(report.job_id ?? ""), "barang-gagal.xlsx")}
                  >
                    <Download aria-hidden="true" />
                    {t("impor.failed.download")}
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => void download(downloadImportTemplate, "template-barang.xlsx")}>
                    <Download aria-hidden="true" />
                    {t("impor.template")}
                  </Button>
                )}
                <Button
                  asChild
                  variant="outline"
                  className={cn(OPNAME.filePicker, busy && "pointer-events-none opacity-60")}
                >
                  <label>
                    <Upload aria-hidden="true" />
                    {busy === "check" ? t("impor.checking") : t(file ? "impor.pick_other" : "impor.pick")}
                    <input
                      type="file"
                      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      disabled={busy != null}
                      onChange={(event) => void handlePick(event)}
                      className="sr-only"
                    />
                  </label>
                </Button>
              </div>
              {downloadFailed ? <ErrorNote>{t("impor.download_error")}</ErrorNote> : null}
            </CardContent>
          </Card>
        </RevealGroup>

        {failure ? (
          <ErrorNote>
            {t(`impor.error.${failure.code}`, {
              columns: failure.columns.join(", "),
              rows: formatNumber(IMPOR_RULES.maxRows),
            })}
          </ErrorNote>
        ) : null}
        {report && report.unknown_columns.length > 0 ? (
          <ShiftNote text={t("impor.unknown", { columns: report.unknown_columns.join(", ") })} />
        ) : null}

        {report && counts ? (
          <ImporRows
            rows={report.rows}
            counts={counts}
            tab={tab}
            page={page}
            onTab={(next) => {
              setTab(next);
              setPage(1);
            }}
            onPage={setPage}
          />
        ) : null}

        {report && counts && !isSaved ? (
          <div className={OPNAME.bar}>
            <p role="status" className={OPNAME.progress}>
              {counts.new === 0 ? t("impor.none_new") : t("impor.ready")}
            </p>
            <Button size="lg" disabled={busy != null || counts.new === 0} onClick={() => void handleSave()}>
              {busy === "save" ? t("gerak.form.saving") : t("impor.save", { count: formatNumber(counts.new) })}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

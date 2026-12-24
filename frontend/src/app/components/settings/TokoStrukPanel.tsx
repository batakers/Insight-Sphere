"use client";

import { useId, useMemo, useState, type SyntheticEvent } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { CardTitle } from "@/app/components/ui/card";
import { Checkbox } from "@/app/components/ui/checkbox";
import { TextField } from "@/app/components/ui/field";
import { useSaveStoreSettings, useStoreSettings, type SaveSettingsResult } from "@/app/hooks/useStoreSettings";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate, wibMinutes } from "@/app/lib/beranda-view";
import { KASIR } from "@/app/lib/kasir-ui";
import { PENGATURAN } from "@/app/lib/pengaturan-ui";
import type { ReceiptSale } from "@/app/lib/pos-completed-sale";
import { printReceipt, receiptHtml } from "@/app/lib/print-receipt";
import type { StoreSettings, StoreSettingsValues } from "@/app/lib/settings-client";
import { changedSettings, receiptStore, settingsForm, TOKO_RULES } from "@/app/lib/toko-view";
import { ListSkeleton } from "../ListCard";
import { ErrorNote, SavedNote } from "../Notes";

const PREVIEW_MIN_HEIGHT = 320;

/** The example sale of the preview; the caption says it is an example. */
function exampleSale(t: (key: string) => string): ReceiptSale {
  return {
    transactionId: "f1dc341a-0000-4000-8000-000000000000",
    total: 47_250,
    method: "CASH",
    lines: [
      { name: t("toko.example.paper"), quantity: 1, price: 43_000, lineTotal: 43_000 },
      { name: t("toko.example.pen"), quantity: 2, price: 2_125, lineTotal: 4_250 },
    ],
    discount: null,
    cash: { received: 50_000, change: 2_750 },
    recordedAt: { date: "2026-12-18", time: "14:31:00" },
  };
}

function Toggle({ label, help, checked, onChange }: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={PENGATURAN.toggle}>
      <span className="min-w-0 flex-1">
        {label}
        {help ? <span className={PENGATURAN.toggleHelp}>{help}</span> : null}
      </span>
      <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} />
    </label>
  );
}

function Form({ saved }: { saved: StoreSettings }) {
  const { t, lang } = useTranslation();
  const id = useId();
  const save = useSaveStoreSettings();
  const [form, setForm] = useState<StoreSettingsValues>(() => settingsForm(saved));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SaveSettingsResult | null>(null);
  const [previewHeight, setPreviewHeight] = useState(PREVIEW_MIN_HEIGHT);
  const [printedAt] = useState(() => new Date());
  const changed = changedSettings(saved, form);

  const edit = (patch: Partial<StoreSettingsValues>) => {
    setResult(null);
    setForm((current) => ({ ...current, ...patch }));
  };
  const html = useMemo(
    () =>
      receiptHtml(
        t,
        lang,
        exampleSale(t),
        receiptStore(form, { branchName: t("toko.example.branch"), cashierName: t("toko.example.cashier") }),
        printedAt,
      ),
    [t, lang, form, printedAt],
  );
  const fitPreview = (event: SyntheticEvent<HTMLIFrameElement>) => {
    const height = event.currentTarget.contentDocument?.documentElement.scrollHeight;
    if (height) setPreviewHeight(Math.max(PREVIEW_MIN_HEIGHT, height));
  };

  const handleSave = async () => {
    if (busy || changed.length === 0) return;
    setBusy(true);
    setResult(null);
    const next = await save(form);
    setBusy(false);
    setResult(next);
    if (next.ok) setForm(settingsForm(next.settings));
  };

  const text = (name: "store_name" | "receipt_name" | "receipt_thanks", maxLength: number, placeholder: string) => (
    <TextField
      id={`${id}-${name}`}
      label={t(`toko.${name}`)}
      help={t(`toko.${name}_help`)}
      maxLength={maxLength}
      value={form[name]}
      placeholder={placeholder}
      onChange={(value) => edit({ [name]: value })}
    />
  );

  return (
    <div className={PENGATURAN.split}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void handleSave();
        }}
        className="flex min-w-0 flex-col gap-5"
      >
        <div>
          <CardTitle>{t("toko.section.store")}</CardTitle>
          <p className="mt-1.5 mb-0 text-caption leading-snug text-text-secondary">
            {saved.updated_at
              ? t("toko.updated", {
                  name: saved.updated_by_name ?? "—",
                  date: formatFactsDate(saved.updated_at, lang),
                  time: formatClock(wibMinutes(saved.updated_at), lang),
                })
              : t("toko.never_updated")}
          </p>
        </div>
        {text("store_name", TOKO_RULES.maxName, "")}
        <CardTitle>{t("toko.section.receipt")}</CardTitle>
        {text("receipt_name", TOKO_RULES.maxReceiptName, form.store_name.trim().slice(0, TOKO_RULES.maxReceiptName))}
        {text("receipt_thanks", TOKO_RULES.maxThanks, t("pos.receipt.thanks"))}
        <div className="flex flex-col">
          <Toggle
            label={t("toko.show_cashier")}
            checked={form.receipt_show_cashier}
            onChange={(checked) => edit({ receipt_show_cashier: checked })}
          />
          <Toggle
            label={t("toko.auto_print")}
            help={t("toko.auto_print_help")}
            checked={form.receipt_auto_print}
            onChange={(checked) => edit({ receipt_auto_print: checked })}
          />
        </div>

        {result?.ok ? (
          <SavedNote>{t("toko.saved")}</SavedNote>
        ) : result ? (
          <ErrorNote>{t(`toko.error.${result.reason}`)}</ErrorNote>
        ) : null}
        <div className="flex flex-wrap gap-2 [&>*]:flex-1">
          <Button
            variant="outline"
            size="lg"
            disabled={busy || changed.length === 0}
            onClick={() => {
              setResult(null);
              setForm(settingsForm(saved));
            }}
          >
            {t("toko.cancel")}
          </Button>
          <Button type="submit" size="lg" disabled={busy || changed.length === 0}>
            {busy ? t("toko.saving") : t("toko.save")}
          </Button>
        </div>

        <section aria-labelledby={`${id}-fixed`}>
          <CardTitle id={`${id}-fixed`}>{t("toko.fixed")}</CardTitle>
          <dl className="mt-2 mb-0">
            {(["timezone", "rounding", "methods", "paper"] as const).map((rule) => (
              <div key={rule} className={PENGATURAN.fixedRow}>
                <dt className="text-text-secondary">{t(`toko.fixed.${rule}`)}</dt>
                <dd className="m-0 text-right">{t(`toko.fixed.${rule}_value`)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </form>

      <figure className={PENGATURAN.preview}>
        <iframe
          title={t("toko.preview")}
          tabIndex={-1}
          srcDoc={html}
          sandbox="allow-same-origin"
          onLoad={fitPreview}
          style={{ height: previewHeight }}
          className={KASIR.success.paper}
        />
        <figcaption className={KASIR.success.caption}>{t("toko.preview_caption")}</figcaption>
        <Button variant="outline" onClick={() => printReceipt(html)}>
          <Printer aria-hidden="true" />
          {t("toko.test_print")}
        </Button>
      </figure>
    </div>
  );
}

/** "Toko & struk" (board Pengaturan): what every receipt says, with a live 58 mm preview. Admin and owner. */
export function TokoStrukPanel() {
  const { t } = useTranslation();
  const { settings, isError, retry } = useStoreSettings();
  if (settings) return <Form saved={settings} />;
  return isError ? (
    <ErrorNote onRetry={retry}>{t("toko.load_error")}</ErrorNote>
  ) : (
    <ListSkeleton label={t("toko.loading")} />
  );
}

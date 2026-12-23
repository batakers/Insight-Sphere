"use client";

import { useId, useMemo, useState, type SyntheticEvent } from "react";
import { Check, Printer } from "lucide-react";
import { useSaveStoreSettings, useStoreSettings, type SaveSettingsResult } from "@/app/hooks/useStoreSettings";
import { useTranslation } from "@/app/i18n";
import { formatClock, formatFactsDate, wibMinutes } from "@/app/lib/beranda-view";
import { KASIR } from "@/app/lib/kasir-ui";
import { PENGATURAN } from "@/app/lib/pengaturan-ui";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { ReceiptSale } from "@/app/lib/pos-completed-sale";
import { printReceipt, receiptHtml } from "@/app/lib/print-receipt";
import { PROFIL } from "@/app/lib/profil-ui";
import type { StoreSettings, StoreSettingsValues } from "@/app/lib/settings-client";
import { SIZE } from "@/app/lib/spacing";
import { changedSettings, receiptStore, settingsForm, TOKO_RULES } from "@/app/lib/toko-view";
import { cn } from "@/app/lib/utils";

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
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className={PENGATURAN.checkbox}
      />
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
    <div className="min-w-0">
      <label htmlFor={`${id}-${name}`} className={PENGGUNA.label}>
        {t(`toko.${name}`)}
      </label>
      <input
        id={`${id}-${name}`}
        type="text"
        autoComplete="off"
        maxLength={maxLength}
        value={form[name]}
        placeholder={placeholder}
        onChange={(event) => edit({ [name]: event.target.value })}
        aria-describedby={`${id}-${name}-help`}
        className={PENGGUNA.input}
      />
      <p id={`${id}-${name}-help`} className={PENGGUNA.fieldHelp}>
        {t(`toko.${name}_help`)}
      </p>
    </div>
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
          <h2 className={PROFIL.cardTitle}>{t("toko.section.store")}</h2>
          <p className={PENGGUNA.fieldHelp}>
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
        <h2 className={PROFIL.cardTitle}>{t("toko.section.receipt")}</h2>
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
          <p role="status" className={cn(PENGGUNA.saved, "m-0")}>
            <span aria-hidden="true" className={PENGGUNA.savedIcon}>
              <Check className={SIZE.iconSm} />
            </span>
            {t("toko.saved")}
          </p>
        ) : result ? (
          <p role="alert" className={cn(PENGGUNA.formError, "m-0")}>
            {t(`toko.error.${result.reason}`)}
          </p>
        ) : null}
        <div className={PENGGUNA.formActions}>
          <button
            type="button"
            disabled={busy || changed.length === 0}
            onClick={() => {
              setResult(null);
              setForm(settingsForm(saved));
            }}
            className={PENGGUNA.actionButton}
          >
            {t("toko.cancel")}
          </button>
          <button type="submit" disabled={busy || changed.length === 0} className={PENGGUNA.primaryButton}>
            {busy ? t("toko.saving") : t("toko.save")}
          </button>
        </div>

        <section aria-labelledby={`${id}-fixed`}>
          <h2 id={`${id}-fixed`} className={PROFIL.cardTitle}>
            {t("toko.fixed")}
          </h2>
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
        <button type="button" onClick={() => printReceipt(html)} className={PENGGUNA.outlineButton}>
          <Printer className={SIZE.iconMd} aria-hidden="true" />
          {t("toko.test_print")}
        </button>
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
    <div role="alert" className={cn(PENGGUNA.formError, "m-4")}>
      <span className="min-w-0 flex-1">{t("toko.load_error")}</span>
      <button type="button" onClick={retry} className={PENGGUNA.outlineButton}>
        {t("toko.retry")}
      </button>
    </div>
  ) : (
    <div role="status" aria-label={t("toko.loading")} className="flex flex-col gap-3 p-6 md:p-8">
      {[0, 1, 2].map((row) => (
        <span key={row} aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-12 w-full")} />
      ))}
    </div>
  );
}

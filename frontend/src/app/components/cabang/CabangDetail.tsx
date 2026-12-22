"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { Check, ChevronDown, Lock, X } from "lucide-react";
import { ConfirmBox } from "@/app/components/pengguna/ConfirmBox";
import { useMlStores, type CabangActions, type CabangResult } from "@/app/hooks/useCabangData";
import { useTranslation } from "@/app/i18n";
import type { BranchListItem } from "@/app/lib/branch-client";
import { CABANG } from "@/app/lib/cabang-ui";
import {
  CABANG_LIMITS,
  createRequest,
  dayText,
  formErrors,
  formOf,
  updateRequest,
  type CabangErrorCode,
  type CabangForm,
} from "@/app/lib/cabang-view";
import { formatNumber } from "@/app/lib/format";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";
import { CabangHistory } from "./CabangHistory";

export interface CabangDetailProps {
  /** null = a new branch. */
  branch: BranchListItem | null;
  /** First values of a new branch. */
  blank: CabangForm;
  /** The form that opened this panel just made the branch. */
  justCreated: boolean;
  server: CabangActions;
  /** Where the staff of a branch are listed; null for roles that cannot open it. */
  staffHref: string | null;
  onClose: () => void;
  onCreated: (branchId: string) => void;
  inDialog: boolean;
  titleId: string;
}

type Saved = "created" | "saved" | "deactivated" | "reactivated";

interface FieldProps {
  id: string;
  label: string;
  error?: string | null;
  help?: string;
  children: ReactNode;
}

function Field({ id, label, error, help, children }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className={CABANG.label}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-note`} className={CABANG.fieldError}>
          {error}
        </p>
      ) : help ? (
        <p id={`${id}-note`} className={CABANG.fieldHelp}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

/**
 * One branch: its data, its AI reference store, its staff count, and what
 * changed when. "Tersimpan" appears only after the server answered.
 */
export function CabangDetail({
  branch,
  blank,
  justCreated,
  server,
  staffHref,
  onClose,
  onCreated,
  inDialog,
  titleId,
}: CabangDetailProps) {
  const { t, lang } = useTranslation();
  const mlStores = useMlStores();
  const [form, setForm] = useState<CabangForm>(() => (branch ? formOf(branch) : blank));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<CabangErrorCode | null>(null);
  /** Which part of the panel the last answer belongs to. */
  const [from, setFrom] = useState<"form" | "status">("form");
  const [saved, setSaved] = useState<Saved | null>(justCreated ? "created" : null);

  const errors = showErrors ? formErrors(form) : {};
  const changes = branch ? updateRequest(form, branch) : null;
  const dirty = changes === null || Object.keys(changes).length > 0;
  const staff = branch?.active_user_count ?? null;
  const fieldId = (name: string) => `${titleId}-${name}`;
  const note = (name: string, shown: boolean) => (shown ? `${fieldId(name)}-note` : undefined);

  const edit = (patch: Partial<CabangForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setError(null);
    setSaved(null);
  };

  /** Runs one server call; the answer decides what the panel says. */
  const send = async (call: () => Promise<CabangResult>, done: Saved) => {
    setBusy(true);
    setFrom(done === "created" || done === "saved" ? "form" : "status");
    setError(null);
    setSaved(null);
    const result = await call();
    setBusy(false);
    setConfirming(false);
    if (!result.ok) setError(result.error);
    else if (done === "created") onCreated(result.data.id);
    else setSaved(done);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !dirty) return;
    setShowErrors(true);
    if (Object.keys(formErrors(form)).length > 0) return;
    if (branch && changes) void send(() => server.update(branch.id, changes), "saved");
    else void send(() => server.create(createRequest(form)), "created");
  };

  const required = (field: "code" | "name" | "address") =>
    errors[field] ? t(`cabang.form.error.${field}`) : null;
  const text = (field: "code" | "name", maxLength: number) => (
    <Field id={fieldId(field)} label={t(`cabang.form.${field}`)} error={required(field)}>
      <input
        id={fieldId(field)}
        type="text"
        autoComplete="off"
        maxLength={maxLength}
        value={form[field]}
        onChange={(event) => edit({ [field]: event.target.value })}
        aria-invalid={errors[field] ? true : undefined}
        aria-describedby={note(field, Boolean(errors[field]))}
        className={CABANG.input}
      />
    </Field>
  );

  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={CABANG.panelTitle}>
      {branch ? branch.name : t("cabang.add")}
    </h2>
  );
  // Beside the button that caused it, so the answer is in view on a long panel.
  const message = error ? (
    <p role="alert" className={CABANG.formError}>
      {t(`cabang.error.${error}`)}
    </p>
  ) : saved ? (
    <p role="status" className={CABANG.saved}>
      <span aria-hidden="true" className={CABANG.savedIcon}>
        <Check className={SIZE.iconSm} />
      </span>
      {t(`cabang.saved.${saved}`)}
    </p>
  ) : null;
  // A store that left the dataset, or a list that did not load, must not silently clear the choice.
  const mlMissing =
    form.mlStore !== "" && !mlStores.data?.some((store) => String(store.store_nbr) === form.mlStore);

  return (
    <>
      <div className={CABANG.panelHead}>
        <div className="min-w-0">
          {inDialog ? <Dialog.Title asChild>{heading}</Dialog.Title> : heading}
          <p className={CABANG.panelMeta}>
            {branch
              ? t("cabang.panel.meta", { nbr: branch.store_nbr, date: dayText(branch.created_at, lang) })
              : t("cabang.panel.new")}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("cabang.panel.close")} className={CABANG.close}>
          <X className={SIZE.iconMd} aria-hidden="true" />
        </button>
      </div>

      {saved === "created" ? message : null}

      <form noValidate onSubmit={handleSubmit} className={CABANG.form} aria-label={branch ? branch.name : t("cabang.add")}>
        {branch ? (
          <div>
            <p className={CABANG.label}>{t("cabang.form.number")}</p>
            <p className={cn("m-0", CABANG.lockedNumber)}>
              <Lock className={SIZE.iconSm} aria-hidden="true" />
              {branch.store_nbr}
            </p>
            <p className={CABANG.fieldHelp}>{t("cabang.form.number_locked")}</p>
          </div>
        ) : (
          <Field
            id={fieldId("number")}
            label={t("cabang.form.number")}
            error={errors.storeNbr ? t("cabang.form.error.number") : null}
            help={t("cabang.form.number_new")}
          >
            <input
              id={fieldId("number")}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={9}
              value={form.storeNbr}
              onChange={(event) => edit({ storeNbr: event.target.value })}
              aria-invalid={errors.storeNbr ? true : undefined}
              aria-describedby={note("number", true)}
              className={CABANG.input}
            />
          </Field>
        )}

        {text("name", CABANG_LIMITS.name)}
        {text("code", CABANG_LIMITS.code)}

        <Field id={fieldId("address")} label={t("cabang.form.address")} error={required("address")}>
          <textarea
            id={fieldId("address")}
            rows={2}
            autoComplete="off"
            value={form.address}
            onChange={(event) => edit({ address: event.target.value })}
            aria-invalid={errors.address ? true : undefined}
            aria-describedby={note("address", Boolean(errors.address))}
            className={CABANG.textarea}
          />
        </Field>

        <Field id={fieldId("phone")} label={t("cabang.form.phone")}>
          <input
            id={fieldId("phone")}
            type="tel"
            autoComplete="off"
            maxLength={CABANG_LIMITS.phone}
            value={form.phone}
            onChange={(event) => edit({ phone: event.target.value })}
            className={CABANG.input}
          />
        </Field>

        <Field
          id={fieldId("email")}
          label={t("cabang.form.email")}
          error={errors.email ? t("cabang.form.error.email") : null}
        >
          <input
            id={fieldId("email")}
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            value={form.email}
            onChange={(event) => edit({ email: event.target.value })}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={note("email", Boolean(errors.email))}
            className={CABANG.input}
          />
        </Field>

        <div>
          <div className={CABANG.pair}>
            {(["opening", "closing"] as const).map((field) => (
              <div key={field}>
                <label htmlFor={fieldId(field)} className={CABANG.label}>
                  {t(`cabang.form.${field}`)}
                </label>
                <input
                  id={fieldId(field)}
                  type="time"
                  value={form[field]}
                  onChange={(event) => edit({ [field]: event.target.value })}
                  aria-invalid={errors.hours ? true : undefined}
                  aria-describedby={note("hours", Boolean(errors.hours))}
                  className={CABANG.input}
                />
              </div>
            ))}
          </div>
          {errors.hours ? (
            <p id={`${fieldId("hours")}-note`} className={CABANG.fieldError}>
              {t(errors.hours === "same" ? "cabang.form.error.hours_same" : "cabang.form.error.hours_pair")}
            </p>
          ) : null}
        </div>

        <Field
          id={fieldId("ml")}
          label={t("cabang.form.ml")}
          error={mlStores.isError ? t("cabang.form.error.ml_load") : null}
          help={t("cabang.form.ml_help")}
        >
          <div className={CABANG.selectField}>
            <select
              id={fieldId("ml")}
              value={form.mlStore}
              onChange={(event) => edit({ mlStore: event.target.value })}
              disabled={mlStores.data === null}
              aria-describedby={note("ml", true)}
              className={CABANG.selectInput}
            >
              <option value="">{t("cabang.ml.none")}</option>
              {mlMissing ? <option value={form.mlStore}>{`#${form.mlStore}`}</option> : null}
              {mlStores.data?.map((store) => (
                <option key={store.store_nbr} value={store.store_nbr}>
                  {t("cabang.ml.option", { nbr: store.store_nbr, city: store.city, type: store.type })}
                </option>
              ))}
            </select>
            <ChevronDown className={CABANG.selectInputIcon} aria-hidden="true" />
          </div>
        </Field>

        {from === "form" && saved !== "created" ? message : null}
        <div className={CABANG.formActions}>
          <button type="button" onClick={onClose} disabled={busy} className={CABANG.actionButton}>
            {t("cabang.form.cancel")}
          </button>
          <button type="submit" disabled={busy || !dirty} className={CABANG.primaryButton}>
            {t(busy ? "cabang.form.saving" : branch ? "cabang.form.save" : "cabang.form.create")}
          </button>
        </div>
      </form>

      {branch ? (
        <>
          {staff != null ? (
            <div className={CABANG.staffRow}>
              <span className="py-2.5">{t("cabang.staff_active", { count: formatNumber(staff) })}</span>
              {staffHref ? (
                <Link href={staffHref} className={CABANG.staffLink}>
                  {t("cabang.staff_link")}
                </Link>
              ) : null}
            </div>
          ) : null}

          <CabangHistory branchId={branch.id} />

          <div className={CABANG.section}>
            {from === "status" ? message : null}
            {!branch.is_active ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void send(() => server.reactivate(branch.id), "reactivated")}
                className={CABANG.actionButton}
              >
                {t("cabang.reactivate")}
              </button>
            ) : confirming ? (
              <ConfirmBox
                question={t("cabang.deactivate.confirm", { name: branch.name })}
                confirmLabel={t("cabang.deactivate.yes")}
                cancelLabel={t("cabang.form.cancel")}
                disabled={busy}
                onConfirm={() => void send(() => server.deactivate(branch.id), "deactivated")}
                onCancel={() => setConfirming(false)}
              />
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy || staff == null || staff > 0}
                  aria-describedby={fieldId("deactivate-help")}
                  onClick={() => setConfirming(true)}
                  className={cn(CABANG.actionButton, CABANG.dangerText)}
                >
                  {t("cabang.deactivate")}
                </button>
                <p id={fieldId("deactivate-help")} className={CABANG.actionHelp}>
                  {staff ? t("cabang.deactivate.blocked", { count: formatNumber(staff) }) : t("cabang.deactivate.help")}
                </p>
              </>
            )}
          </div>
        </>
      ) : null}
    </>
  );
}

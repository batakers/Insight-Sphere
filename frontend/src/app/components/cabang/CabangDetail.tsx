"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/app/components/ui/button";
import { Field, FieldNote, ReadonlyField, SelectField, TextField } from "@/app/components/ui/field";
import { Label } from "@/app/components/ui/label";
import { Textarea } from "@/app/components/ui/textarea";
import { useMlStores, type CabangActions, type CabangResult } from "@/app/hooks/useCabangData";
import { useRefusedForm } from "@/app/hooks/useRefusedForm";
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
import { ConfirmDialog } from "../ConfirmDialog";
import { ErrorNote, SavedNote } from "../Notes";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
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
}

type Saved = "created" | "saved" | "deactivated" | "reactivated";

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
}: CabangDetailProps & PanelFrame) {
  const { t, lang } = useTranslation();
  const mlStores = useMlStores();
  const [form, setForm] = useState<CabangForm>(() => (branch ? formOf(branch) : blank));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CabangErrorCode | null>(null);
  /** Which part of the panel the last answer belongs to. */
  const [from, setFrom] = useState<"form" | "status">("form");
  const [saved, setSaved] = useState<Saved | null>(justCreated ? "created" : null);

  const errors = showErrors ? formErrors(form) : {};
  const changes = branch ? updateRequest(form, branch) : null;
  const dirty = changes === null || Object.keys(changes).length > 0;
  const staff = branch?.active_user_count ?? null;
  const fieldId = (name: string) => `${titleId}-${name}`;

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
    if (!result.ok) setError(result.error);
    else if (done === "created") onCreated(result.data.id);
    else setSaved(done);
  };

  const { formRef, refuse } = useRefusedForm();
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !dirty) return;
    setShowErrors(true);
    if (Object.keys(formErrors(form)).length > 0) return refuse();
    if (branch && changes) void send(() => server.update(branch.id, changes), "saved");
    else void send(() => server.create(createRequest(form)), "created");
  };

  const text = (field: "code" | "name", maxLength: number) => (
    <TextField
      id={fieldId(field)}
      label={t(`cabang.form.${field}`)}
      error={errors[field] ? t(`cabang.form.error.${field}`) : null}
      maxLength={maxLength}
      value={form[field]}
      onChange={(value) => edit({ [field]: value })}
    />
  );

  // Beside the button that caused it, so the answer is in view on a long panel.
  const message = error ? (
    <ErrorNote>{t(`cabang.error.${error}`)}</ErrorNote>
  ) : saved ? (
    <SavedNote>{t(`cabang.saved.${saved}`)}</SavedNote>
  ) : null;
  // A store that left the dataset, or a list that did not load, must not silently clear the choice.
  const mlMissing =
    form.mlStore !== "" && !mlStores.data?.some((store) => String(store.store_nbr) === form.mlStore);

  return (
    <>
      <PanelHead
        title={branch ? branch.name : t("cabang.add")}
        onClose={onClose}
        takesFocus={!branch}
        inDialog={inDialog}
        titleId={titleId}
      >
        <PanelMeta>
          {branch
            ? t("cabang.panel.meta", { nbr: branch.store_nbr, date: dayText(branch.created_at, lang) })
            : t("cabang.panel.new")}
        </PanelMeta>
      </PanelHead>

      {saved === "created" ? message : null}

      <form ref={formRef} noValidate onSubmit={handleSubmit} className={CABANG.form} aria-label={branch ? branch.name : t("cabang.add")}>
        {branch ? (
          <ReadonlyField label={t("cabang.form.number")} help={t("cabang.form.number_locked")} locked>
            {branch.store_nbr}
          </ReadonlyField>
        ) : (
          <TextField
            id={fieldId("number")}
            label={t("cabang.form.number")}
            error={errors.storeNbr ? t("cabang.form.error.number") : null}
            help={t("cabang.form.number_new")}
            inputMode="numeric"
            maxLength={9}
            value={form.storeNbr}
            onChange={(storeNbr) => edit({ storeNbr })}
          />
        )}

        {text("name", CABANG_LIMITS.name)}
        {text("code", CABANG_LIMITS.code)}

        <Field>
          <Label htmlFor={fieldId("address")}>{t("cabang.form.address")}</Label>
          <Textarea
            id={fieldId("address")}
            rows={2}
            autoComplete="off"
            value={form.address}
            onChange={(event) => edit({ address: event.target.value })}
            aria-invalid={errors.address ? true : undefined}
            aria-describedby={errors.address ? `${fieldId("address")}-note` : undefined}
          />
          <FieldNote id={fieldId("address")} error={errors.address ? t("cabang.form.error.address") : null} />
        </Field>

        <TextField
          id={fieldId("phone")}
          label={t("cabang.form.phone")}
          error={errors.phone ? t("cabang.form.error.phone") : null}
          type="tel"
          maxLength={CABANG_LIMITS.phone}
          value={form.phone}
          onChange={(phone) => edit({ phone })}
        />
        <TextField
          id={fieldId("email")}
          label={t("cabang.form.email")}
          error={errors.email ? t("cabang.form.error.email") : null}
          type="email"
          autoCapitalize="none"
          value={form.email}
          onChange={(email) => edit({ email })}
        />

        <div>
          <div className={CABANG.pair}>
            {(["opening", "closing"] as const).map((field) => (
              <TextField
                key={field}
                id={fieldId(field)}
                label={t(`cabang.form.${field}`)}
                type="time"
                value={form[field]}
                onChange={(value) => edit({ [field]: value })}
                aria-invalid={errors.hours ? true : undefined}
                aria-describedby={errors.hours ? `${fieldId("hours")}-note` : undefined}
              />
            ))}
          </div>
          <FieldNote
            id={fieldId("hours")}
            error={
              errors.hours
                ? t(errors.hours === "same" ? "cabang.form.error.hours_same" : "cabang.form.error.hours_pair")
                : null
            }
          />
        </div>

        <SelectField
          id={fieldId("ml")}
          label={t("cabang.form.ml")}
          error={mlStores.isError ? t("cabang.form.error.ml_load") : null}
          help={t("cabang.form.ml_help")}
          value={form.mlStore}
          onChange={(mlStore) => edit({ mlStore })}
          disabled={mlStores.data === null}
        >
          <option value="">{t("cabang.ml.none")}</option>
          {mlMissing ? <option value={form.mlStore}>{`#${form.mlStore}`}</option> : null}
          {mlStores.data?.map((store) => (
            <option key={store.store_nbr} value={store.store_nbr}>
              {t("cabang.ml.option", { nbr: store.store_nbr, city: store.city, type: store.type })}
            </option>
          ))}
        </SelectField>

        {from === "form" && saved !== "created" ? message : null}
        <div className={CABANG.formActions}>
          <Button variant="outline" size="lg" onClick={onClose} disabled={busy}>
            {t("cabang.form.cancel")}
          </Button>
          <Button
            type="submit"
            size="lg"
            disabled={!dirty || (busy && from === "status")}
            busy={busy && from === "form"}
            busyLabel={t("cabang.form.saving")}
          >
            {t(branch ? "cabang.form.save" : "cabang.form.create")}
          </Button>
        </div>
      </form>

      {branch ? (
        <>
          {staff != null ? (
            <div className={CABANG.staffRow}>
              <span className="py-2.5">{t("cabang.staff_active", { count: formatNumber(staff) })}</span>
              {staffHref ? (
                <Button asChild variant="link" className="px-3.5">
                  <Link href={staffHref}>{t("cabang.staff_link")}</Link>
                </Button>
              ) : null}
            </div>
          ) : null}

          <CabangHistory branchId={branch.id} />

          <div className={CABANG.section}>
            {from === "status" ? message : null}
            {!branch.is_active ? (
              <Button
                variant="outline"
                size="lg"
                disabled={busy && from === "form"}
                busy={busy && from === "status"}
                onClick={() => void send(() => server.reactivate(branch.id), "reactivated")}
              >
                {t("cabang.reactivate")}
              </Button>
            ) : (
              <>
                <ConfirmDialog
                  title={t("cabang.deactivate.title", { name: branch.name })}
                  description={t("cabang.deactivate.confirm")}
                  confirmLabel={t("cabang.deactivate.yes")}
                  cancelLabel={t("cabang.form.cancel")}
                  danger
                  onConfirm={() => send(() => server.deactivate(branch.id), "deactivated")}
                  fallbackId={titleId}
                >
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy || staff == null || staff > 0}
                    aria-describedby={fieldId("deactivate-help")}
                    className="text-danger-text"
                  >
                    {t("cabang.deactivate")}
                  </Button>
                </ConfirmDialog>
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

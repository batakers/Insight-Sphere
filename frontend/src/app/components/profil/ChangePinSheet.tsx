"use client";

import { useReducer, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { PinField } from "@/app/components/auth/PinField";
import { AUTH } from "@/app/lib/auth-screen";
import { PROFIL } from "@/app/lib/profil-ui";
import {
  SUBMIT_IDLE,
  canSubmitChangePin,
  changePinChecks,
  classifyChangePinError,
  sanitizePin,
  submitReducer,
} from "@/app/lib/profil-view";
import { cn } from "@/app/lib/utils";
import type { ActionResult } from "@/app/hooks/useProfilActions";
import { FormError } from "./ProfilStates";
import { ProfilSheet } from "./ProfilSheet";

interface ChangePinSheetProps {
  onClose: () => void;
  onSubmit: (payload: { current_pin: string; new_pin: string }) => Promise<ActionResult<{ message: string }>>;
  /** Called only after the server saved the new PIN. */
  onChanged: () => void;
}

const FORM_ID = "profil-change-pin";

/**
 * Ganti PIN (papan Profil, baris PIN): PIN sekarang, lalu PIN baru dua kali,
 * 4–6 angka dengan keyboard angka, lewat `/api/auth/change-password`.
 * Menggantikan form "Ganti Password" lama yang meminta 8 karakter.
 */
export function ChangePinSheet({ onClose, onSubmit, onChanged }: ChangePinSheetProps) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, dispatch] = useReducer(submitReducer, SUBMIT_IDLE);
  const submitting = state.status === "submitting";
  const checks = changePinChecks(current, next, confirm);
  const ready = canSubmitChangePin(current, next, confirm);
  const errorId = state.error ? `${FORM_ID}-error` : undefined;

  const change = (setter: (value: string) => void) => (value: string) => {
    setter(sanitizePin(value));
    dispatch({ type: "edited" });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || submitting) return;
    dispatch({ type: "submitted" });
    const result = await onSubmit({ current_pin: current, new_pin: next });
    if (result.ok) {
      dispatch({ type: "confirmed" });
      onChanged();
      return;
    }
    dispatch({ type: "rejected", error: classifyChangePinError(result.failure) });
  };

  const checklist = [
    { done: checks.length, label: t("profil.pin.check_length") },
    { done: checks.match, label: t("profil.pin.check_match") },
    { done: checks.differs, label: t("profil.pin.check_differs") },
  ];

  return (
    <ProfilSheet
      title={t("profil.pin.title")}
      meta={t("profil.pin.subtitle")}
      onClose={onClose}
      dismissible={!submitting}
      initialFocusId="profil-pin-current"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className={PROFIL.secondaryButton}>
            {t("profil.cancel")}
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={!ready || submitting}
            aria-busy={submitting}
            className={PROFIL.primaryButton}
          >
            {submitting ? t("profil.saving") : t("profil.pin.save")}
          </button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <PinField
          id="profil-pin-current"
          label={t("profil.pin.current")}
          value={current}
          onChange={change(setCurrent)}
          autoComplete="current-password"
          invalid={state.error === "wrong_current_pin"}
          describedBy={errorId}
          disabled={submitting}
        />
        <PinField
          id="profil-pin-new"
          label={t("profil.pin.new")}
          value={next}
          onChange={change(setNext)}
          autoComplete="new-password"
          describedBy={errorId}
          disabled={submitting}
        />
        <PinField
          id="profil-pin-confirm"
          label={t("profil.pin.confirm")}
          value={confirm}
          onChange={change(setConfirm)}
          autoComplete="new-password"
          invalid={confirm.length > 0 && !checks.match}
          describedBy={errorId}
          disabled={submitting}
        />

        <ul className={AUTH.checks} aria-label={t("profil.pin.checks")}>
          {checklist.map((item) => (
            <li key={item.label} className={cn(AUTH.check, item.done ? AUTH.checkDone : AUTH.checkTodo)}>
              {item.done ? (
                <span className={AUTH.checkIconDone} aria-hidden="true">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ) : (
                <span className={AUTH.checkIconTodo} aria-hidden="true" />
              )}
              <span>
                {item.label}
                <span className="sr-only">{item.done ? ` ${t("profil.pin.check_done")}` : ""}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className={PROFIL.box}>{t("profil.session.others_out")}</div>

        {state.error ? <FormError id={errorId}>{t(`profil.error.${state.error}`)}</FormError> : null}
      </form>
    </ProfilSheet>
  );
}

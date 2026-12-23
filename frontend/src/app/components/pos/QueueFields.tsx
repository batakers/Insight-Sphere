"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useNow } from "@/app/hooks/useNow";
import { useTranslation } from "@/app/i18n";
import { dueInput, formatDue, type QueueDraft, type QueueErrors } from "@/app/lib/antrian-view";
import { KASIR } from "@/app/lib/kasir-ui";

interface QueueFieldsProps {
  draft: QueueDraft;
  onChange: (draft: QueueDraft) => void;
  /** Lama pekerjaan yang paling lama di pesanan ini. */
  minutes: number;
  errors: QueueErrors;
  /** Naik setiap Bayar ditekan dengan isian yang belum lengkap: fokus ke isian pertama yang salah. */
  focusSignal: number;
}

/** Nama, nomor WhatsApp, dan janji selesai untuk pesanan yang ditunggu (SPEC 4.8). */
export function QueueFields({ draft, onChange, minutes, errors, focusSignal }: QueueFieldsProps) {
  const { t, lang } = useTranslation();
  const ids = useId();
  const now = useNow();
  const [changingTime, setChangingTime] = useState(draft.dueAt !== null);
  const boxRef = useRef<HTMLDivElement>(null);
  const handledSignal = useRef(focusSignal);
  const due = draft.dueAt ?? dueInput(now, minutes);

  useEffect(() => {
    if (focusSignal === handledSignal.current) return;
    handledSignal.current = focusSignal;
    const input = boxRef.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
    if (input && input.offsetParent !== null) input.focus();
  }, [focusSignal]);

  const field = (name: "name" | "phone", error: string | undefined) => (
    <div className="min-w-0">
      <label htmlFor={`${ids}-${name}`} className={KASIR.queue.label}>
        {t(`kasir.queue.${name}`)}
      </label>
      <input
        id={`${ids}-${name}`}
        type={name === "phone" ? "tel" : "text"}
        autoComplete="off"
        maxLength={name === "phone" ? 30 : 100}
        value={draft[name]}
        onChange={(event) => onChange({ ...draft, [name]: event.target.value })}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${ids}-${name}-error` : undefined}
        className={KASIR.queue.input}
      />
      {error ? (
        <p id={`${ids}-${name}-error`} className={KASIR.queue.error}>
          {error}
        </p>
      ) : null}
    </div>
  );

  return (
    <div ref={boxRef} role="group" aria-label={t("kasir.queue.title")} className={KASIR.queue.box}>
      <div className={KASIR.queue.head}>
        <span>{t("kasir.queue.due", { time: formatDue(`${due}:00+07:00`, now, lang) })}</span>
        <button
          type="button"
          onClick={() => {
            onChange({ ...draft, dueAt: changingTime ? null : due });
            setChangingTime(!changingTime);
          }}
          className={KASIR.order.chip}
        >
          {t(changingTime ? "kasir.queue.automatic" : "kasir.queue.change")}
        </button>
      </div>
      {changingTime ? (
        <div>
          <label htmlFor={`${ids}-due`} className={KASIR.queue.label}>
            {t("kasir.queue.due_label")}
          </label>
          <input
            id={`${ids}-due`}
            type="datetime-local"
            value={due}
            onChange={(event) => onChange({ ...draft, dueAt: event.target.value || null })}
            aria-invalid={errors.dueAt ? true : undefined}
            aria-describedby={errors.dueAt ? `${ids}-due-error` : undefined}
            className={KASIR.queue.input}
          />
          {errors.dueAt ? (
            <p id={`${ids}-due-error`} className={KASIR.queue.error}>
              {t("kasir.queue.due_past")}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className={KASIR.queue.fields}>
        {field("name", errors.name && t("kasir.queue.name_required"))}
        {field("phone", errors.phone && t("kasir.queue.phone_invalid"))}
      </div>
    </div>
  );
}

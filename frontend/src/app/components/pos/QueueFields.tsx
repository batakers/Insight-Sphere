"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/app/components/ui/button";
import { TextField } from "@/app/components/ui/field";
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
  /** A demo account: other visitors read what is typed here (SPEC 4.14). */
  demo: boolean;
}

/** Nama, nomor WhatsApp, dan janji selesai untuk pesanan yang ditunggu (SPEC 4.8). */
export function QueueFields({ draft, onChange, minutes, errors, focusSignal, demo }: QueueFieldsProps) {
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

  const field = (name: "name" | "phone", error: string | undefined, help: string) => (
    <TextField
      id={`${ids}-${name}`}
      type={name === "phone" ? "tel" : "text"}
      label={t(`kasir.queue.${name}`)}
      error={error}
      help={demo ? help : null}
      maxLength={name === "phone" ? 30 : 100}
      value={draft[name]}
      onChange={(value) => onChange({ ...draft, [name]: value })}
    />
  );

  return (
    <div ref={boxRef} role="group" aria-label={t("kasir.queue.title")} className={KASIR.queue.box}>
      <div className={KASIR.queue.head}>
        <span>{t("kasir.queue.due", { time: formatDue(`${due}:00+07:00`, now, lang) })}</span>
        <Button
          variant="ghost"
          onClick={() => {
            onChange({ ...draft, dueAt: changingTime ? null : due });
            setChangingTime(!changingTime);
          }}
          className="px-3"
        >
          {t(changingTime ? "kasir.queue.automatic" : "kasir.queue.change")}
        </Button>
      </div>
      {changingTime ? (
        <TextField
          id={`${ids}-due`}
          type="datetime-local"
          label={t("kasir.queue.due_label")}
          error={errors.dueAt ? t("kasir.queue.due_past") : null}
          value={due}
          onChange={(dueAt) => onChange({ ...draft, dueAt: dueAt || null })}
        />
      ) : null}
      <div className={KASIR.queue.fields}>
        {field("name", errors.name && t("kasir.queue.name_required"), t("kasir.queue.demo_name"))}
        {field("phone", errors.phone && t("kasir.queue.phone_invalid"), t("kasir.queue.demo_phone"))}
      </div>
    </div>
  );
}

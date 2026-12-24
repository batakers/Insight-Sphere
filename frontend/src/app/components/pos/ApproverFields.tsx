"use client";

import type { KeyboardEvent, RefObject } from "react";
import { LockKeyhole } from "lucide-react";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { PinField } from "@/app/components/auth/PinField";
import { Field } from "@/app/components/ui/field";
import { useAuth } from "@/app/context/AuthContext";
import { useTranslation } from "@/app/i18n";
import { AUTH } from "@/app/lib/auth-screen";
import { DEMO_APPROVER, DEMO_PIN } from "@/app/lib/demo-account";
import { KASIR } from "@/app/lib/kasir-ui";

interface ApproverFieldsProps {
  /** Awalan id, dari `useId()` dialognya. */
  ids: string;
  username: string;
  onUsername: (value: string) => void;
  pin: string;
  onPin: (value: string) => void;
  /** Kolom yang ditolak server; null kalau tidak ada. */
  invalid: "username" | "pin" | null;
  /** id pesan salah yang sedang tampil. */
  errorId: string | undefined;
  /** Enter di kolom PIN. */
  onSubmit: () => void;
  usernameRef: RefObject<HTMLInputElement | null>;
  pinRef: RefObject<HTMLInputElement | null>;
}

/**
 * Username dan PIN atasan, untuk diskon dan refund. Bukan `<form>` dan PIN-nya
 * bertanda kode sekali pakai, supaya browser kasir tidak menawarkan menyimpannya.
 */
export function ApproverFields({
  ids,
  username,
  onUsername,
  pin,
  onPin,
  invalid,
  errorId,
  onSubmit,
  usernameRef,
  pinRef,
}: ApproverFieldsProps) {
  const { t } = useTranslation();
  const { user } = useAuth();

  // Enter hanya bekerja di sini. Di kolom lain, Enter bisa datang dari scanner barcode.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (event.target === usernameRef.current) pinRef.current?.focus();
    else onSubmit();
  };

  return (
    <div role="group" aria-labelledby={`${ids}-approver`} className={KASIR.discount.approver} onKeyDown={onKeyDown}>
      <h3 id={`${ids}-approver`} className={KASIR.discount.approverTitle}>
        <LockKeyhole className="size-4" aria-hidden="true" />
        {t("kasir.discount.approver")}
      </h3>
      <Field>
        <Label htmlFor={`${ids}-username`}>{t("kasir.discount.username")}</Label>
        <Input
          ref={usernameRef}
          id={`${ids}-username`}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          value={username}
          onChange={(event) => onUsername(event.target.value)}
          aria-invalid={invalid === "username" || undefined}
          aria-describedby={errorId}
          className="h-12"
        />
      </Field>
      <PinField
        id={`${ids}-pin`}
        label={t("kasir.discount.pin")}
        value={pin}
        onChange={onPin}
        autoComplete="one-time-code"
        hint={t("kasir.discount.pin_hint")}
        describedBy={errorId}
        invalid={invalid === "pin"}
        inputRef={pinRef}
      />
      {user?.isDemo && <p className={AUTH.hint}>{t("kasir.demo.approver", { username: DEMO_APPROVER, pin: DEMO_PIN })}</p>}
    </div>
  );
}

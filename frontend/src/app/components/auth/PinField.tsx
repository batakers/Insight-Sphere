"use client";

import { useState, type Ref } from "react";
import { Field, FieldDescription } from "@/app/components/ui/field";
import { Label } from "@/app/components/ui/label";
import { AUTH } from "@/app/lib/auth-screen";
import { PIN_MAX_LENGTH, sanitizePin } from "@/app/lib/sign-in";
import { cn } from "@/app/lib/utils";

interface PinFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** "current-password" (Masuk), "new-password" (PIN baru), "one-time-code" (2FA). */
  autoComplete: "current-password" | "new-password" | "one-time-code";
  /** Dots for a PIN; digits for the 2FA code. */
  masked?: boolean;
  /** Number of boxes (6 for both the PIN and the 2FA code). */
  boxes?: number;
  /** Text under the boxes, linked with aria-describedby. */
  hint?: string;
  /** Extra ids for aria-describedby (an error notice). */
  describedBy?: string;
  invalid?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Defaults to digits only, at most `boxes`. */
  sanitize?: (raw: string) => string;
}

/**
 * Kolom PIN atau kode 2FA berbentuk kotak per angka (papan Masuk, Masuk2FA,
 * PINBaru, TerimaUndangan).
 *
 * Isian aslinya satu `<input>` biasa yang direntangkan tak terlihat di atas
 * kotak, jadi label, keyboard angka di HP, isi otomatis pengelola sandi dan
 * kode SMS/OTP, tempel, dan pembaca layar tetap bekerja seperti isian biasa.
 * Kotak hanya tampilan (`aria-hidden`); kotak berikutnya bergaris tebal saat
 * isian aktif.
 */
export function PinField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  masked = true,
  boxes = PIN_MAX_LENGTH,
  hint,
  describedBy,
  invalid = false,
  autoFocus = false,
  disabled = false,
  inputRef,
  sanitize,
}: PinFieldProps) {
  const [focused, setFocused] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  const describedByIds = [hintId, describedBy].filter(Boolean).join(" ") || undefined;
  const current = Math.min(value.length, boxes - 1);
  const clean = sanitize ?? ((raw: string) => sanitizePin(raw).slice(0, boxes));

  return (
    <Field>
      <Label htmlFor={id}>{label}</Label>
      <div className={AUTH.pinWrap}>
        <div className={AUTH.pinBoxes} aria-hidden="true">
          {Array.from({ length: boxes }, (_, index) => {
            const char = value[index];
            return (
              <span
                key={index}
                className={cn(
                  AUTH.pinBox,
                  invalid && AUTH.pinBoxInvalid,
                  focused && index === current && AUTH.pinBoxCurrent,
                )}
              >
                {char !== undefined && (masked ? <span className={AUTH.pinDot} /> : char)}
              </span>
            );
          })}
        </div>
        <input
          id={id}
          ref={inputRef}
          type={masked ? "password" : "text"}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={autoComplete}
          maxLength={boxes}
          value={value}
          onChange={(event) => onChange(clean(event.target.value))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedByIds}
          autoFocus={autoFocus}
          disabled={disabled}
          className={AUTH.pinInput}
        />
      </div>
      {hint && (
        <FieldDescription id={hintId} className="mt-2 leading-normal">
          {hint}
        </FieldDescription>
      )}
    </Field>
  );
}

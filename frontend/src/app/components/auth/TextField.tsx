"use client";

import type { InputHTMLAttributes, Ref } from "react";
import { Field, FieldDescription } from "@/app/components/ui/field";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { AUTH } from "@/app/lib/auth-screen";
import { cn } from "@/app/lib/utils";

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> {
  id: string;
  label: string;
  /** Text under the field, linked with aria-describedby. */
  hint?: string;
  /** Extra ids for aria-describedby (an error notice). */
  describedBy?: string;
  invalid?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Wrapper class. */
  className?: string;
  /** Extra class for the input, e.g. `font-mono` for codes. */
  inputClassName?: string;
}

/** Kolom teks 52 px di layar publik (R3), dengan `<label>` sungguhan. */
export function TextField({
  id,
  label,
  hint,
  describedBy,
  invalid = false,
  inputRef,
  className,
  inputClassName,
  ...inputProps
}: TextFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const describedByIds = [hintId, describedBy].filter(Boolean).join(" ") || undefined;

  return (
    <Field className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        ref={inputRef}
        aria-invalid={invalid || undefined}
        aria-describedby={describedByIds}
        className={cn(AUTH.input, inputClassName)}
        {...inputProps}
      />
      {hint && (
        <FieldDescription id={hintId} className="mt-2 leading-normal">
          {hint}
        </FieldDescription>
      )}
    </Field>
  );
}

"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/app/lib/utils";
import { Input } from "./input";
import { Label } from "./label";

interface FieldTexts {
  id: string;
  label: React.ReactNode;
  /** Replaces the help while it is there, and marks the field red. */
  error?: React.ReactNode;
  help?: React.ReactNode;
}

const describedBy = ({ id, error, help }: Omit<FieldTexts, "label">) => (error || help ? `${id}-note` : undefined);

/** The line under a field: what is wrong, or how to fill it in. */
function FieldNote({ id, error, help }: Omit<FieldTexts, "label">) {
  if (!error && !help) return null;
  return (
    <p
      id={`${id}-note`}
      className={cn("mt-1.5 mb-0 text-caption leading-snug", error ? "text-danger-text" : "text-text-secondary")}
    >
      {error || help}
    </p>
  );
}

type TextFieldProps = Omit<React.ComponentProps<typeof Input>, "onChange" | "id"> &
  FieldTexts & { value: string; onChange: (value: string) => void };

/** Label, text field, and one line of help or error. */
function TextField({ id, label, error, help, onChange, className, ...props }: TextFieldProps) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="text"
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy({ id, error, help })}
        className={cn(props.inputMode === "numeric" && "tabular-nums", className)}
        {...props}
      />
      <FieldNote id={id} error={error} help={help} />
    </div>
  );
}

type SelectFieldProps = Omit<React.ComponentProps<"select">, "onChange" | "id"> &
  FieldTexts & { value: string; onChange: (value: string) => void };

/** The same around the browser's own select, so a phone opens its own picker. */
function SelectField({ id, label, error, help, onChange, className, ...props }: SelectFieldProps) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <select
          id={id}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy({ id, error, help })}
          className={cn(
            "block h-11 w-full appearance-none truncate rounded-xl border border-border-input bg-bg-field pr-9 pl-3.5 text-body text-text-primary outline-none",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
            "disabled:bg-bg-readonly disabled:text-text-strong aria-invalid:border-danger-text",
            className,
          )}
          {...props}
        />
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-text-strong" />
      </div>
      <FieldNote id={id} error={error} help={help} />
    </div>
  );
}

export { FieldNote, TextField, SelectField };

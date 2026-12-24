import type { ReactNode } from "react";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { cn } from "@/app/lib/utils";

interface InfoBoxProps {
  label?: string;
  help?: string | null;
  children: ReactNode;
}

/** One fact of an account or invite in the panel. */
export function InfoBox({ label, help, children }: InfoBoxProps) {
  return (
    <div className={PENGGUNA.box}>
      {label ? <p className={PENGGUNA.boxLabel}>{label}</p> : null}
      {children}
      {help ? <p className={PENGGUNA.boxHelp}>{help}</p> : null}
    </div>
  );
}

/** The value itself, or grey words when it was never filled in. */
export function InfoValue({ value, empty }: { value: string | null | undefined; empty?: string }) {
  return <p className={cn(PENGGUNA.boxValue, !value && PENGGUNA.noValue)}>{value || empty}</p>;
}

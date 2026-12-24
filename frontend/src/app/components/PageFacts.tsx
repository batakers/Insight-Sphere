import type { ReactNode } from "react";
import { PENGGUNA } from "@/app/lib/pengguna-ui";

interface PageFactsProps {
  children?: ReactNode;
  /**
   * While the rest is loading: the same sentence with made-up numbers. It is
   * drawn as a grey bar, so the line already takes its room and nothing below
   * it moves when the real numbers arrive.
   */
  sample?: string | null;
}

/** The grey line under a page title. */
export function PageFacts({ children, sample }: PageFactsProps) {
  if (!children && !sample) return null;
  return (
    <p className={PENGGUNA.facts}>
      {children}
      {children && sample ? " · " : null}
      {sample ? (
        <span aria-hidden="true" className="appear-late rounded-xl bg-bg-muted box-decoration-clone text-transparent select-none">
          {sample}
        </span>
      ) : null}
    </p>
  );
}

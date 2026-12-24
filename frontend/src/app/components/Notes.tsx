"use client";

import type { ComponentProps, ReactNode } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { cn } from "@/app/lib/utils";

interface ErrorNoteProps extends ComponentProps<"div"> {
  onRetry?: () => void;
  retrying?: boolean;
}

/** Something went wrong; with `onRetry` it can be tried again. */
export function ErrorNote({ children, onRetry, retrying = false, className, ...props }: ErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className={cn("flex items-center gap-3 rounded-2xl bg-danger-bg px-4 py-2.5 text-body text-text-primary outline-none", className)}
      {...props}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry} disabled={retrying}>
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}

interface EmptyNoteProps {
  title: string;
  /** The active filters, so it is clear why nothing is here. */
  detail?: string | null;
  /** At most one way out. */
  action?: { label: string; onClick: () => void } | null;
}

/** An empty list: one short sentence and at most one button. */
export function EmptyNote({ title, detail, action }: EmptyNoteProps) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="m-0 text-body-lg font-medium">{title}</p>
      {detail ? <p className="m-0 text-small text-text-secondary">{detail}</p> : null}
      {action ? (
        <Button variant="outline" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** The server confirmed it. */
export function SavedNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="status" className={cn("m-0 flex items-center gap-2.5 text-small text-text-primary", className)}>
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-lime text-on-lime">
        <Check className="size-3.5" />
      </span>
      {children}
    </p>
  );
}

/** Old numbers stay on screen while new ones are on their way. */
export function RefreshingBadge() {
  const { t } = useTranslation();
  return (
    <Badge role="status" className="gap-2 px-3 py-1.5 text-text-primary">
      <span aria-hidden="true" className="size-2 rounded-full bg-action-ink ring-3 ring-brand-lime" />
      {t("common.refreshing")}
    </Badge>
  );
}

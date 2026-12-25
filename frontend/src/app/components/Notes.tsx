"use client";

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/app/components/ui/alert";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/app/components/ui/empty";
import { useTranslation } from "@/app/i18n";
import { cn } from "@/app/lib/utils";

interface NoteProps extends ComponentProps<"div"> {
  /** Red: it did not work. Yellow: something to know first. Grey: nothing changed. */
  tone?: "danger" | "warning" | "info";
  /** Buttons at the end of the line. */
  action?: ReactNode;
}

/** One line in a colored box. */
export function Note({ tone, action, children, ...props }: NoteProps) {
  return (
    <Alert role="status" variant={tone} {...props}>
      <AlertDescription>{children}</AlertDescription>
      {action ? <AlertAction>{action}</AlertAction> : null}
    </Alert>
  );
}

interface ErrorNoteProps extends Omit<NoteProps, "tone" | "action"> {
  onRetry?: () => void;
  retrying?: boolean;
}

/** Something went wrong; with `onRetry` it can be tried again. */
export function ErrorNote({ onRetry, retrying = false, ...props }: ErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <Note
      tone="danger"
      role="alert"
      action={
        onRetry ? (
          <Button variant="outline" onClick={onRetry} busy={retrying}>
            {t("common.retry")}
          </Button>
        ) : null
      }
      {...props}
    />
  );
}

interface EmptyNoteProps {
  title: string;
  /** The active filters, so it is clear why nothing is here. */
  detail?: string | null;
  /** At most one way out: something to do here, or another page. */
  action?: { label: string; onClick: () => void; href?: never } | { label: string; href: string } | null;
}

/** An empty list: one short sentence and at most one button. */
export function EmptyNote({ title, detail, action }: EmptyNoteProps) {
  return (
    <Empty role="status">
      <EmptyTitle>{title}</EmptyTitle>
      {detail ? <EmptyDescription>{detail}</EmptyDescription> : null}
      {!action ? null : action.href !== undefined ? (
        <Button asChild variant="outline">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : (
        <Button variant="outline" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </Empty>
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
export function RefreshingBadge({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Badge role="status" className="gap-2 px-3 py-1.5 text-text-primary">
      <span aria-hidden="true" className="size-2 rounded-full bg-action-ink ring-3 ring-brand-lime" />
      {children ?? t("common.refreshing")}
    </Badge>
  );
}

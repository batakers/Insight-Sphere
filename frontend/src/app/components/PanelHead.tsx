"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { SheetTitle } from "@/app/components/ui/sheet";
import { useTranslation } from "@/app/i18n";
import { cn } from "@/app/lib/utils";

/** What a panel gives its content (`DockedPanel`). */
export interface PanelFrame {
  /** Inside the sheet the title is the title of the dialog. */
  inDialog: boolean;
  titleId: string;
}

interface PanelHeadProps extends PanelFrame {
  title: string;
  /** In front of the title. */
  avatar?: ReactNode;
  /** A title in another size: the queue number. */
  titleClassName?: string;
  onClose: () => void;
  /** Something here may not be lost yet: a save under way, codes not written down. */
  closeDisabled?: boolean;
  /** A form beside the list takes the focus to its title; the sheet moves the focus itself. */
  takesFocus?: boolean;
  /** Facts and tags under the title. */
  children?: ReactNode;
}

/** Title of a detail or form panel, with its close button. */
export function PanelHead({
  title,
  avatar,
  titleClassName,
  onClose,
  closeDisabled,
  takesFocus = false,
  inDialog,
  titleId,
  children,
}: PanelHeadProps) {
  const { t } = useTranslation();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus && !inDialog) headingRef.current?.focus();
  }, [takesFocus, inDialog]);

  // In the sheet Radix gives the title its own id, and an explicit undefined would remove it.
  const heading = (
    <h2
      ref={headingRef}
      tabIndex={takesFocus ? -1 : undefined}
      {...(inDialog ? {} : { id: titleId })}
      className={cn("m-0 text-title font-medium break-words outline-none", titleClassName)}
    >
      {title}
    </h2>
  );
  return (
    <div className="flex items-start justify-between gap-2.5">
      <div className="flex min-w-0 items-center gap-3">
        {avatar}
        <div className="flex min-w-0 flex-col items-start gap-1">
          {inDialog ? <SheetTitle asChild>{heading}</SheetTitle> : heading}
          {children}
        </div>
      </div>
      <Button variant="secondary" size="icon" onClick={onClose} disabled={closeDisabled} aria-label={t("common.close")}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

/** The grey line under the title. */
export function PanelMeta({ children }: { children: ReactNode }) {
  return <p className="m-0 text-small text-text-secondary tabular-nums">{children}</p>;
}

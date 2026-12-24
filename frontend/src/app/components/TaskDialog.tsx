"use client";

import { useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { ChevronLeft, X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Dialog, DialogClose, DialogTitle, TaskDialogContent } from "@/app/components/ui/dialog";
import { cn } from "@/app/lib/utils";

interface TaskDialogProps {
  title: string;
  /** For a dialog that changes in place: the page moves the focus here at every step. */
  titleRef?: RefObject<HTMLHeadingElement | null>;
  /** Small line above the title: a greeting, or "Langkah 1 dari 2". */
  above?: ReactNode;
  /** In front of the title. */
  avatar?: ReactNode;
  /** Facts under the title. */
  meta?: ReactNode;
  closeLabel: string;
  /** Closing means going back to another page, so the button shows an arrow. */
  back?: boolean;
  /** A tap beside the card does nothing: what was counted would be lost. */
  locked?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * One task at the till. The page mounts it only while it is open, so PINs and
 * counts are gone when it closes. With a mouse the focus starts at the field
 * marked `data-autofocus`; on a touch screen it does not, or the keyboard would
 * cover the choices, unless the field is all there is (`"always"`).
 */
export function TaskDialog({
  title,
  titleRef,
  above,
  avatar,
  meta,
  closeLabel,
  back = false,
  locked = false,
  onClose,
  children,
}: TaskDialogProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  // There is no Dialog.Trigger, so the button that opened the dialog is remembered here.
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const Icon = back ? ChevronLeft : X;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <TaskDialogContent
        ref={contentRef}
        aria-describedby={undefined}
        onPointerDownOutside={(event) => {
          if (locked) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const typing = window.matchMedia("(pointer: fine)").matches;
          const field = contentRef.current?.querySelector<HTMLElement>("[data-autofocus]");
          const wanted = field && (typing || field.dataset.autofocus === "always");
          (wanted ? field : contentRef.current)?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener?.isConnected) opener.focus();
        }}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 pt-3 pb-3 md:pt-6">
          <div className="flex min-w-0 items-center gap-3">
            {avatar}
            <div className="min-w-0">
              {above ? <p className="m-0 text-small text-text-secondary">{above}</p> : null}
              <DialogTitle
                ref={titleRef}
                tabIndex={titleRef ? -1 : undefined}
                className="m-0 font-display text-display-md leading-tight font-extrabold outline-none"
              >
                {title}
              </DialogTitle>
              {meta ? <p className="mt-1 mb-0 text-small text-text-secondary tabular-nums">{meta}</p> : null}
            </div>
          </div>
          <DialogClose asChild>
            <Button variant="secondary" size="icon" aria-label={closeLabel}>
              <Icon aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
        {children}
      </TaskDialogContent>
    </Dialog>
  );
}

/** The part that scrolls. The 4 px at the sides keep the focus rings whole. */
export function TaskBody({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("-mx-1 flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto overscroll-contain px-1 py-1", className)}
      {...props}
    />
  );
}

/** The buttons, always in view: cancel and the action, or `grid-cols-1` for one under the other. */
export function TaskFoot({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-2.5 pt-4 pb-4 md:pb-6", className)}
      {...props}
    />
  );
}

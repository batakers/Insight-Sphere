"use client";

import { useRef, useState, type ReactElement } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/app/components/ui/alert-dialog";
import { Button } from "@/app/components/ui/button";

interface ConfirmDialogProps {
  /** Asks what, and about which one: "Hentikan Promo A?" */
  title: string;
  /** What happens, and what cannot be undone. */
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  /** The window stays open until the server has answered; the panel behind it says what went wrong. */
  onConfirm: () => Promise<unknown>;
  /** Gets the focus when the button that opened this is gone afterwards. */
  fallbackId: string;
  /** The button that asks. */
  children: ReactElement;
}

/** "Yakin?" before something that cannot simply be done again. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  fallbackId,
  children,
}: ConfirmDialogProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    await onConfirm();
    setBusy(false);
    setOpen(false);
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next);
      }}
    >
      <AlertDialogTrigger ref={triggerRef} asChild>
        {children}
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          if (triggerRef.current) return;
          event.preventDefault();
          document.getElementById(fallbackId)?.focus();
        }}
      >
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline" size="lg" disabled={busy}>
              {cancelLabel}
            </Button>
          </AlertDialogCancel>
          <Button variant={danger ? "danger" : "default"} size="lg" disabled={busy} onClick={() => void handleConfirm()}>
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

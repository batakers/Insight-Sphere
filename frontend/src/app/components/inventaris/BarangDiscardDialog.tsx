"use client";

import { useRef } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/app/components/ui/alert-dialog";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";

interface BarangDiscardDialogProps {
  open: boolean;
  onClose: () => void;
  /** Runs once the window is gone, so whatever opens next can take the focus. */
  onDiscard: () => void;
}

/** Asked before Barang baru or Ubah barang loses what was typed (K-18). */
export function BarangDiscardDialog({ open, onClose, onDiscard }: BarangDiscardDialogProps) {
  const { t } = useTranslation();
  /** Kept from the press until the window is gone: by then the page has forgotten what was pressed. */
  const discard = useRef<(() => void) | null>(null);
  /** This window has no button of its own, so it returns the focus itself. */
  const pressed = useRef<Element | null>(null);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent
        onOpenAutoFocus={() => {
          pressed.current = document.activeElement;
        }}
        onCloseAutoFocus={() => {
          if (pressed.current instanceof HTMLElement) pressed.current.focus();
          discard.current?.();
          discard.current = null;
        }}
      >
        <AlertDialogTitle>{t("inventaris.discard.title")}</AlertDialogTitle>
        <AlertDialogDescription>{t("inventaris.discard.text")}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline" size="lg">
              {t("inventaris.discard.keep")}
            </Button>
          </AlertDialogCancel>
          <Button
            variant="danger"
            size="lg"
            onClick={() => {
              discard.current = onDiscard;
              onClose();
            }}
          >
            {t("inventaris.discard.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

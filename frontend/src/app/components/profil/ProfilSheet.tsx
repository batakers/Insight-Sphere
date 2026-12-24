"use client";

import { useId, useState, type ReactNode } from "react";
import { Sheet, SheetContent } from "@/app/components/ui/sheet";
import { PROFIL } from "@/app/lib/profil-ui";
import { PanelHead, PanelMeta } from "../PanelHead";

interface ProfilSheetProps {
  title: string;
  /** Line under the title, e.g. "Langkah 2 dari 3". */
  meta?: string;
  onClose: () => void;
  /**
   * False while the sheet must stay open (the backup codes before "Saya sudah
   * menyimpan"): the close button is disabled and Esc or a click outside do
   * nothing.
   */
  dismissible?: boolean;
  /** Buttons at the bottom (the one charcoal button and its outline partner). */
  footer?: ReactNode;
  /**
   * Field focused when the sheet opens (the first PIN box), set through Radix
   * instead of `autoFocus`.
   */
  initialFocusId?: string;
  children: ReactNode;
}

/**
 * Lembar Profil untuk Ganti PIN dan verifikasi 2 langkah: dari bawah di HP,
 * dan panel kanan mulai 768 px seperti papan "Verifikasi 2 langkah".
 *
 * Radix Dialog menangani perilaku dialog: fokus tertahan di dalam, Esc
 * menutup, fokus kembali ke tombol pembuka, dan halaman di belakang tidak
 * ikut menggulir. Induknya memasang lembar ini hanya selama terbuka, jadi
 * isian (PIN, kunci 2FA, kode cadangan) hilang begitu lembar ditutup.
 */
export function ProfilSheet({
  title,
  meta,
  onClose,
  dismissible = true,
  footer,
  initialFocusId,
  children,
}: ProfilSheetProps) {
  const titleId = useId();
  // The button that opened the sheet. There is no Dialog.Trigger (the page
  // mounts the sheet only while open), so Radix cannot find it by itself.
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && dismissible) onClose();
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          const field = initialFocusId ? document.getElementById(initialFocusId) : null;
          if (!field) return;
          event.preventDefault();
          field.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener?.isConnected) opener.focus();
        }}
        onEscapeKeyDown={(event) => {
          if (!dismissible) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (!dismissible) event.preventDefault();
        }}
      >
        <div className={PROFIL.sheetHead}>
          <PanelHead title={title} onClose={onClose} closeDisabled={!dismissible} inDialog titleId={titleId}>
            {meta ? <PanelMeta>{meta}</PanelMeta> : null}
          </PanelHead>
        </div>
        <div className={PROFIL.sheetBody}>{children}</div>
        {footer ? <div className={PROFIL.sheetFoot}>{footer}</div> : null}
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { useState, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { Z } from "@/app/lib/elevation";
import { PROFIL } from "@/app/lib/profil-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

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
 * Lembar Profil untuk Ganti PIN dan verifikasi 2 langkah. Di HP dan tablet
 * lembar ini memenuhi layar dengan jarak aman di keempat sisi, dan mulai
 * 1024 px menjadi panel kanan seperti papan "Verifikasi 2 langkah".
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
  const { t } = useTranslation();
  // The button that opened the sheet. There is no Dialog.Trigger (the page
  // mounts the sheet only while open), so Radix cannot find it by itself.
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && dismissible) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, PROFIL.overlay)} />
        <Dialog.Content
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
          className={cn(Z.modal, PROFIL.sheet)}
        >
          <div className={PROFIL.sheetHead}>
            <div className="min-w-0">
              <Dialog.Title className={PROFIL.sheetTitle}>{title}</Dialog.Title>
              {meta ? <p className={PROFIL.sheetMeta}>{meta}</p> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={!dismissible}
              aria-label={t("profil.sheet.close")}
              className={PROFIL.sheetClose}
            >
              <X className={SIZE.iconMd} aria-hidden="true" />
            </button>
          </div>

          <div className={PROFIL.sheetBody}>
            <div className={PROFIL.sheetColumn}>{children}</div>
          </div>

          {footer ? (
            <div className={PROFIL.sheetFoot}>
              <div className={PROFIL.sheetActions}>{footer}</div>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

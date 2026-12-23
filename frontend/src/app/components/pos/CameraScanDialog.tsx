"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useCameraScan } from "@/app/hooks/useCameraScan";
import { useTranslation } from "@/app/i18n";
import type { ScanResult } from "@/app/lib/camera-scan";
import { Z } from "@/app/lib/elevation";
import { KASIR } from "@/app/lib/kasir-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

interface CameraScanDialogProps {
  /** Menambah barangnya ke pesanan dan mengatakan hasilnya. */
  onCode: (code: string) => ScanResult;
  onClose: () => void;
}

const RESULT_TONE = { added: KASIR.camera.added, full: KASIR.note.warning, unknown: KASIR.note.danger } as const;

/** Scan barcode lewat kamera HP. Tetap terbuka supaya beberapa barang bisa di-scan berturut-turut. */
export function CameraScanDialog({ onCode, onClose }: CameraScanDialogProps) {
  const { t } = useTranslation();
  const [result, setResult] = useState<ScanResult | null>(null);
  const { videoRef, state } = useCameraScan((code) => {
    setResult(onCode(code));
    navigator.vibrate?.(60);
  });
  const problem = state !== "starting" && state !== "scanning";

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn(Z.overlay, KASIR.discount.overlay)} />
        <Dialog.Content aria-describedby={undefined} className={cn(Z.modal, KASIR.discount.dialog)}>
          <div className={KASIR.discount.head}>
            <Dialog.Title className={KASIR.discount.title}>{t("kasir.camera.title")}</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" aria-label={t("kasir.camera.close")} className={KASIR.discount.close}>
                <X className={SIZE.iconMd} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className={KASIR.camera.view}>
            <video ref={videoRef} muted playsInline aria-hidden="true" className={KASIR.camera.video} />
            {state === "scanning" ? (
              <span aria-hidden="true" className={KASIR.camera.frame} />
            ) : (
              <p role={problem ? "alert" : "status"} className={KASIR.camera.message}>
                {t(`kasir.camera.state.${state}`)}
              </p>
            )}
          </div>

          <div role="status" className={KASIR.camera.result}>
            {result === null ? (
              <p className={KASIR.camera.hint}>{t("kasir.camera.hint")}</p>
            ) : (
              <p className={cn(KASIR.note.base, RESULT_TONE[result.kind])}>
                {result.kind === "unknown"
                  ? t("kasir.camera.unknown", { code: result.code })
                  : t(`kasir.camera.${result.kind}`, { name: result.name })}
              </p>
            )}
          </div>

          <button type="button" onClick={onClose} className={KASIR.camera.done}>
            {t("kasir.camera.done")}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

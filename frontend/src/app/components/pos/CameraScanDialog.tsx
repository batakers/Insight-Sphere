"use client";

import { useState } from "react";
import { Button } from "@/app/components/ui/button";
import { useCameraScan } from "@/app/hooks/useCameraScan";
import { useTranslation } from "@/app/i18n";
import type { ScanResult } from "@/app/lib/camera-scan";
import { KASIR } from "@/app/lib/kasir-ui";
import { cn } from "@/app/lib/utils";
import { TaskDialog } from "../TaskDialog";

interface CameraScanDialogProps {
  /** Menambah barangnya ke pesanan dan mengatakan hasilnya. */
  onCode: (code: string) => ScanResult;
  onClose: () => void;
}

const RESULT_TONE = {
  added: "bg-brand-lime font-medium text-on-lime",
  full: "bg-warning-bg text-warning-text",
  unknown: "bg-danger-bg text-danger-text",
} as const;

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
    <TaskDialog title={t("kasir.camera.title")} closeLabel={t("kasir.camera.close")} onClose={onClose}>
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
          <p className={cn(KASIR.camera.answer, RESULT_TONE[result.kind])}>
            {result.kind === "unknown"
              ? t("kasir.camera.unknown", { code: result.code })
              : t(`kasir.camera.${result.kind}`, { name: result.name })}
          </p>
        )}
      </div>

      <Button size="xl" onClick={onClose} className="mb-3 md:mb-6">
        {t("kasir.camera.done")}
      </Button>
    </TaskDialog>
  );
}

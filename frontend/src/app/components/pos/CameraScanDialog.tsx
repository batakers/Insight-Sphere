"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, CircleX } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { useCameraScan } from "@/app/hooks/useCameraScan";
import { useTranslation } from "@/app/i18n";
import type { ScanResult } from "@/app/lib/camera-scan";
import { formatRupiah } from "@/app/lib/format";
import { KASIR } from "@/app/lib/kasir-ui";
import { createScanSound } from "@/app/lib/scan-sound";
import { cn } from "@/app/lib/utils";
import { TaskDialog } from "../TaskDialog";

interface CameraScanDialogProps {
  itemCount: number;
  total: number;
  /** Menambah barangnya ke pesanan dan mengatakan hasilnya. */
  onCode: (code: string) => ScanResult;
  onClose: () => void;
}

const RESULT = {
  added: { Icon: Check, tone: "bg-brand-lime text-on-lime", flash: "bg-brand-lime" },
  full: { Icon: CircleAlert, tone: "bg-warning-bg text-warning-text", flash: "bg-warning-bg" },
  unknown: { Icon: CircleX, tone: "bg-danger-bg text-danger-text", flash: "bg-danger-bg" },
} as const;

/** Scan barcode lewat kamera HP. Tetap terbuka supaya beberapa barang bisa di-scan berturut-turut. */
export function CameraScanDialog({ itemCount, total, onCode, onClose }: CameraScanDialogProps) {
  const { t } = useTranslation();
  const [scan, setScan] = useState<{ order: number; result: ScanResult } | null>(null);
  const sound = useRef<ReturnType<typeof createScanSound>>(null);
  useEffect(() => {
    const created = createScanSound();
    sound.current = created;
    return created.close;
  }, []);

  const { videoRef, state } = useCameraScan((code) => {
    const result = onCode(code);
    setScan((last) => ({ order: (last?.order ?? 0) + 1, result }));
    sound.current?.play(result.kind === "added");
    navigator.vibrate?.(result.kind === "added" ? 60 : [60, 80, 60]);
  });
  const problem = state !== "starting" && state !== "scanning";
  const result = scan?.result;
  const look = result && RESULT[result.kind];

  return (
    <TaskDialog title={t("kasir.camera.title")} closeLabel={t("kasir.camera.close")} onClose={onClose}>
      <div className={KASIR.camera.view}>
        <video ref={videoRef} muted playsInline aria-hidden="true" className={KASIR.camera.video} />
        {state === "scanning" ? (
          <span aria-hidden="true" className={KASIR.camera.frame}>
            {look && <span key={scan.order} className={cn(KASIR.camera.flash, look.flash)} />}
          </span>
        ) : (
          <p role={problem ? "alert" : "status"} className={KASIR.camera.message}>
            {t(`kasir.camera.state.${state}`)}
          </p>
        )}
        <div role="status" className={KASIR.camera.result}>
          {result && look ? (
            <div key={scan.order} className={cn(KASIR.camera.answer, look.tone)}>
              <look.Icon aria-hidden="true" className="size-7 shrink-0" />
              <div className="min-w-0">
                <p className={KASIR.camera.answerTitle}>
                  {result.kind === "unknown" ? t("kasir.camera.unknown") : result.name}
                </p>
                <p className="m-0 text-body">
                  {result.kind === "added" && t("kasir.camera.added", { count: result.quantity })}
                  {result.kind === "full" && t("kasir.camera.full")}
                  {result.kind === "unknown" && result.code}
                </p>
              </div>
            </div>
          ) : (
            state === "scanning" && <p className={KASIR.camera.hint}>{t("kasir.camera.hint")}</p>
          )}
        </div>
      </div>

      <div className={cn(KASIR.mobile.barRow, "py-3 md:pb-6")}>
        <div className="min-w-0">
          <p className={KASIR.mobile.barLabel}>
            {t("kasir.order.title")} · {t("kasir.order.items", { count: itemCount })}
          </p>
          <p className={KASIR.mobile.barTotal}>{formatRupiah(total)}</p>
        </div>
        <Button size="xl" onClick={onClose} className={KASIR.mobile.barButton}>
          {t("kasir.camera.done")}
        </Button>
      </div>
    </TaskDialog>
  );
}

"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createBarcodeReader } from "@/app/lib/barcode-reader";
import { cameraProblem, noteScan, type CameraState } from "@/app/lib/camera-scan";

const SCAN_EVERY_MS = 150;
const MAX_FAILURES = 10;

/** Menyalakan kamera belakang selama komponennya tampil, dan memanggil `onCode` sekali per barang. */
export function useCameraScan(onCode: (code: string) => void) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>("starting");
  const report = useEffectEvent(onCode);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    const start = async () => {
      // Browser hanya memberi kamera lewat https (atau localhost).
      if (!navigator.mediaDevices?.getUserMedia) {
        setState("insecure");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        });
        const video = videoRef.current;
        if (stopped || !video) return stop();
        video.srcObject = stream;
        await video.play();
        const reader = createBarcodeReader();
        const seen = new Map<string, number>();
        let failures = 0;
        const look = async () => {
          try {
            const found = await reader.detect(video);
            failures = 0;
            if (stopped) return;
            const now = Date.now();
            for (const { rawValue } of found) if (noteScan(seen, rawValue, now)) report(rawValue);
          } catch {
            // Satu gambar yang gagal dibaca itu biasa; terus-menerus berarti pembacanya tidak jalan.
            failures += 1;
            if (failures >= MAX_FAILURES && !stopped) {
              stop();
              setState("failed");
            }
          }
          if (!stopped) timer = window.setTimeout(() => void look(), SCAN_EVERY_MS);
        };
        if (stopped) return;
        setState("scanning");
        void look();
      } catch (error) {
        if (stopped) return;
        stop();
        setState(cameraProblem(error));
      }
    };
    void start();
    return stop;
  }, []);

  return { videoRef, state };
}

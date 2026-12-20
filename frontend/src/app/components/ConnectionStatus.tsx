"use client";

import { useTranslation } from "@/app/i18n";
import { useOnlineStatus } from "@/app/hooks/useOnlineStatus";
import { cn } from "@/app/lib/utils";

interface ConnectionStatusProps {
  /** card: sidebar; dot: collapsed sidebar; line: phone menu footer. */
  variant: "card" | "dot" | "line";
}

/**
 * Status koneksi di sidebar dan menu layar penuh (SPEC 4.11 "status sinkron").
 * Belum ada data sinkron per cabang, jadi yang tampil hanya koneksi internet
 * perangkat ini, yang memang nyata. Status tidak hanya ditandai warna:
 * selalu ada teks.
 */
export function ConnectionStatus({ variant }: ConnectionStatusProps) {
  const online = useOnlineStatus();
  const { t } = useTranslation();
  const title = online ? t("shell.status.online") : t("shell.status.offline");
  const hint = online ? null : t("shell.status.offline_hint");

  const dot = (
    <span
      aria-hidden="true"
      className={cn(
        "size-2 shrink-0 rounded-full ring-3",
        online ? "bg-action-ink ring-brand-lime" : "bg-danger-text ring-danger-bg",
      )}
    />
  );

  if (variant === "dot") {
    return (
      <span role="status" title={title} className="flex min-h-11 items-center justify-center">
        {dot}
        <span className="sr-only">{title}</span>
      </span>
    );
  }

  if (variant === "line") {
    return (
      <p role="status" className="flex items-center gap-2.5 text-small text-text-primary">
        {dot}
        <span>
          <span className="font-medium">{title}</span>
          {hint && <span className="text-text-secondary"> · {hint}</span>}
        </span>
      </p>
    );
  }

  return (
    <div
      role="status"
      className="flex items-center gap-2.5 rounded-2xl border border-border-divider bg-bg-panel px-3 py-2.5 text-text-primary"
    >
      {dot}
      <span className="min-w-0">
        <span className="block text-small font-medium">{title}</span>
        {hint && <span className="block text-caption text-text-secondary">{hint}</span>}
      </span>
    </div>
  );
}

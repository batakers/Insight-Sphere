"use client";

import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { useOnlineStatus } from "@/app/hooks/useOnlineStatus";
import { SIDEBAR } from "@/app/lib/nav";
import { cn } from "@/app/lib/utils";

interface ConnectionStatusProps {
  /** Icons only (collapsed desktop sidebar): the dot stays, the text is in the tooltip. */
  collapsed?: boolean;
}

/**
 * Status koneksi di sidebar desktop dan di "Lainnya" di bar kelompok (SPEC 4.11 "status sinkron").
 * Belum ada data sinkron per cabang, jadi yang tampil hanya koneksi internet
 * perangkat ini, yang memang nyata. Status tidak hanya ditandai warna:
 * selalu ada teks.
 */
export function ConnectionStatus({ collapsed = false }: ConnectionStatusProps) {
  const online = useOnlineStatus();
  const { t } = useTranslation();
  const title = online ? t("shell.status.online") : t("shell.status.offline");
  const hint = online || collapsed ? null : t("shell.status.offline_hint");

  const dot = (
    <span
      aria-hidden="true"
      className={cn(
        "size-2 shrink-0 rounded-full ring-3",
        online ? "bg-action-ink ring-brand-lime" : "bg-danger-text ring-danger-bg",
      )}
    />
  );

  return (
    <Tip side="right" text={collapsed ? title : undefined}>
      <div
        role="status"
        className={cn(
          "flex items-center gap-3 overflow-hidden rounded-2xl border py-1.5 pr-3 pl-4.25 text-text-primary transition-colors duration-200",
          collapsed ? "border-transparent" : "border-border-divider bg-bg-panel",
        )}
      >
        {dot}
        <span className={cn(SIDEBAR.label, collapsed && "opacity-0")}>
          <span className="block text-small font-medium">{title}</span>
          {hint && <span className="block text-caption whitespace-normal text-text-secondary">{hint}</span>}
        </span>
      </div>
    </Tip>
  );
}

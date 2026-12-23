"use client";

import { Loader2 } from "lucide-react";
import { AuthNotice } from "@/app/components/auth/AuthNotice";
import { useTranslation } from "@/app/i18n";
import { AUTH } from "@/app/lib/auth-screen";
import type { ServerState } from "@/app/lib/server-wake";

/** Memberi tahu kalau server sedang bangun dari tidur, atau tidak menjawab (SPEC 4.14). */
export function ServerNotice({ state }: { state: ServerState }) {
  const { t } = useTranslation();
  if (state === "down") return <AuthNotice tone="danger">{t("auth.server.down")}</AuthNotice>;
  if (state !== "waking") return null;
  return (
    <div role="status" className={AUTH.noticeInfo}>
      <span className={AUTH.noticeIcon} aria-hidden="true">
        <Loader2 className="size-4.5 animate-spin motion-reduce:animate-none" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={AUTH.noticeTitle}>{t("auth.server.waking")}</span>
        {t("auth.server.waking_help")}
      </span>
    </div>
  );
}

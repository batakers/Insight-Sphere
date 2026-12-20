"use client";

import type { ReactNode } from "react";
import { Check, Mail } from "lucide-react";
import { AUTH } from "@/app/lib/auth-screen";

interface AuthNoticeProps {
  /** danger: error, announced at once. success / info: polite status. */
  tone: "danger" | "success" | "info";
  title?: string;
  children?: ReactNode;
  /** Optional button or link at the end of a danger notice (Coba lagi). */
  action?: ReactNode;
  id?: string;
}

/**
 * Pesan di layar publik (R3). Error memakai catatan merah dengan titik dan
 * satu aksi opsional (papan "Keadaan layar"), diumumkan pembaca layar lewat
 * `role="alert"`. Status sukses dan info memakai kotak putih dengan ikon lime
 * (papan Lupa PIN), lewat `role="status"`.
 */
export function AuthNotice({ tone, title, children, action, id }: AuthNoticeProps) {
  const role = tone === "danger" ? "alert" : "status";

  if (tone === "danger") {
    return (
      <div id={id} role={role} className={AUTH.noticeDanger}>
        <span className={AUTH.noticeDangerDot} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          {title && <span className={AUTH.noticeTitle}>{title}</span>}
          {children}
        </span>
        {action}
      </div>
    );
  }

  const Icon = tone === "success" ? Check : Mail;
  return (
    <div id={id} role={role} className={AUTH.noticeInfo}>
      <span className={AUTH.noticeIcon} aria-hidden="true">
        <Icon className="size-4.5" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        {title && <span className={AUTH.noticeTitle}>{title}</span>}
        {children}
      </span>
    </div>
  );
}

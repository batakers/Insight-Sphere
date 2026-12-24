"use client";

import type { ReactNode } from "react";
import { Check, Mail } from "lucide-react";
import { Note } from "@/app/components/Notes";
import { Alert, AlertDescription } from "@/app/components/ui/alert";
import { AUTH } from "@/app/lib/auth-screen";

interface AuthNoticeProps {
  /** danger: error, announced at once. success / info: polite status. */
  tone: "danger" | "success" | "info";
  title?: string;
  children?: ReactNode;
  /** Optional button or link at the end of a danger notice (Coba lagi). */
  action?: ReactNode;
  /** Instead of the check or the envelope. */
  icon?: ReactNode;
  id?: string;
}

/**
 * Pesan di layar publik (R3). Error memakai kotak merah dengan satu aksi
 * opsional, diumumkan pembaca layar lewat `role="alert"`. Status sukses dan
 * info memakai kotak putih dengan ikon lime (papan Lupa PIN), lewat
 * `role="status"`.
 */
export function AuthNotice({ tone, title, children, action, icon, id }: AuthNoticeProps) {
  const text = (
    <>
      {title && <span className="block font-medium">{title}</span>}
      {children}
    </>
  );
  if (tone === "danger") {
    return (
      <Note id={id} tone="danger" role="alert" action={action}>
        {text}
      </Note>
    );
  }
  const Icon = tone === "success" ? Check : Mail;
  return (
    <Alert id={id} role="status" variant="outline">
      <span className={AUTH.noticeIcon} aria-hidden="true">
        {icon ?? <Icon className="size-4.5" strokeWidth={2} />}
      </span>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  );
}

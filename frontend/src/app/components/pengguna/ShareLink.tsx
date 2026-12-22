"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import { buildShareUrl } from "@/app/lib/share-providers";
import { SIZE } from "@/app/lib/spacing";

interface ShareLinkProps {
  label: string;
  link: string;
  /** Message prepared in WhatsApp; the admin picks the contact and sends it. */
  message: string;
  help?: string;
  /** The link was just made: move the focus to it, so it is read out and one tap away. */
  focusOnMount?: boolean;
}

/**
 * One link to hand over: the address itself, "Kirim lewat WhatsApp" (opens
 * WhatsApp with the message filled in; nothing is sent by us), and "Salin
 * tautan". "Tersalin" appears only when the browser really copied it.
 */
export function ShareLink({ label, link, message, help, focusOnMount = false }: ShareLinkProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const sendRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (focusOnMount) sendRef.current?.focus();
  }, [focusOnMount]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <div className={PENGGUNA.box}>
      <p className={PENGGUNA.boxLabel}>{label}</p>
      <p className={PENGGUNA.shareLink}>{link}</p>
      <div className={PENGGUNA.shareActions}>
        <a
          href={buildShareUrl("whatsapp", { text: message })}
          target="_blank"
          rel="noopener noreferrer"
          ref={sendRef}
          className={PENGGUNA.primaryButton}
        >
          <MessageCircle className={SIZE.iconMd} aria-hidden="true" />
          {t("pengguna.share.whatsapp")}
        </a>
        <button type="button" onClick={() => void copy()} className={PENGGUNA.actionButton}>
          {copied === "done" ? (
            <Check className={SIZE.iconMd} aria-hidden="true" />
          ) : (
            <Copy className={SIZE.iconMd} aria-hidden="true" />
          )}
          {copied === "done" ? t("pengguna.share.copied") : t("pengguna.share.copy")}
        </button>
      </div>
      <p role="status" className={copied === "failed" ? PENGGUNA.fieldError : "sr-only"}>
        {copied === "failed" ? t("pengguna.share.copy_failed") : copied === "done" ? t("pengguna.share.copied") : ""}
      </p>
      {help ? <p className={PENGGUNA.boxHelp}>{help}</p> : null}
    </div>
  );
}

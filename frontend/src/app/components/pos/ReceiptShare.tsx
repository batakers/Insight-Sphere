"use client";

import { MessageCircle } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslation } from "@/app/i18n";
import { KASIR } from "@/app/lib/kasir-ui";
import { receiptLink, whatsappReceiptUrl } from "@/app/lib/receipt-share";
import { SIZE } from "@/app/lib/spacing";

const QR_SIZE = 116;

interface ReceiptShareProps {
  code: string;
  storeName: string;
  /** Nomor pelanggan antrian ("62812…"); null berarti kasir memilih kontaknya di WhatsApp. */
  phone: string | null;
}

/** QR struk digital untuk dipindai pembeli, dan Kirim WA dengan teks siap kirim (SPEC 4.9). */
export function ReceiptShare({ code, storeName, phone }: ReceiptShareProps) {
  const { t } = useTranslation();
  const link = receiptLink(window.location.origin, code);
  return (
    <div className={KASIR.success.share}>
      {/* Warna bawaan hitam di atas putih, juga di mode gelap: kamera butuh kontrasnya. */}
      <QRCodeSVG value={link} size={QR_SIZE} level="M" marginSize={2} title={t("struk.qr")} className={KASIR.success.qr} />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p className="m-0 font-medium">{t("struk.share_title")}</p>
        <p className="m-0 text-small text-text-secondary">{t("struk.share_hint")}</p>
        <a
          href={whatsappReceiptUrl({ store: storeName, link, phone })}
          target="_blank"
          rel="noreferrer"
          className={KASIR.success.whatsapp}
        >
          <MessageCircle className={SIZE.iconSm} aria-hidden="true" />
          {t("struk.send_wa")}
        </a>
      </div>
    </div>
  );
}

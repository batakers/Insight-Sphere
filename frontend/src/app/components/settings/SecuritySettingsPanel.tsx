"use client";

import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { useTranslation } from "@/app/i18n";
import { SettingsPanel } from "./SettingsPanel";

/**
 * Tab Keamanan di Pengaturan (R9). Ganti PIN, verifikasi 2 langkah, dan
 * riwayat masuk pindah ke halaman Profil, jadi di sini hanya ada tautan ke
 * sana. Form "Ganti Password" lama (meminta 8 karakter, padahal login memakai
 * PIN 4–6 angka) dan daftar sesi contoh dihapus, supaya tidak ada dua form.
 */
export function SecuritySettingsPanel() {
  const { t } = useTranslation();
  return (
    <SettingsPanel icon={Lock} title={t("profil.settings_link.title")} body={t("profil.settings_link.body")}>
      <Button asChild variant="outline" className="self-start">
        <Link href={NAV_PROFILE.path}>
          {t("profil.settings_link.open")}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </SettingsPanel>
  );
}

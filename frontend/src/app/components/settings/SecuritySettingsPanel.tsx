"use client";

import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { PROFIL } from "@/app/lib/profil-ui";
import { SIZE } from "@/app/lib/spacing";

type SettingsPanelProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
};

/**
 * Tab Keamanan di Pengaturan (R9). Ganti PIN, verifikasi 2 langkah, dan
 * riwayat masuk pindah ke halaman Profil, jadi di sini hanya ada tautan ke
 * sana. Form "Ganti Password" lama (meminta 8 karakter, padahal login memakai
 * PIN 4–6 angka) dan daftar sesi contoh dihapus, supaya tidak ada dua form.
 */
export function SecuritySettingsPanel({ t }: SettingsPanelProps) {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6 md:p-8">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bg-muted text-action-ink">
          <Lock className={SIZE.iconMd} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="m-0 text-title font-medium text-text-primary">{t("profil.settings_link.title")}</h3>
          <p className="mt-1 mb-0 text-body text-text-secondary">{t("profil.settings_link.body")}</p>
        </div>
      </div>
      <Link href={NAV_PROFILE.path} className={`${PROFIL.outlineButton} self-start`}>
        {t("profil.settings_link.open")}
        <ArrowRight className={SIZE.iconSm} aria-hidden="true" />
      </Link>
    </div>
  );
}

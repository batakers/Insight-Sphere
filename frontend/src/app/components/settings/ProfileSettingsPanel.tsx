"use client";

import Link from "next/link";
import { ArrowRight, User } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { PROFIL } from "@/app/lib/profil-ui";
import { SIZE } from "@/app/lib/spacing";

type SettingsPanelProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
};

/**
 * Tab "Profil & Akun" di Pengaturan (review keamanan R9). Data diri diubah di
 * halaman Profil saja, jadi hanya ada satu form: tab ini menampilkan datanya
 * tanpa bisa diubah, dengan tautan ke Profil. Form lama mengirim semua isian
 * sekaligus (termasuk email tanpa PIN dan foto sebesar 2 MB), menampilkan
 * "[object Object]" untuk error 422, dan punya log aktivitas contoh.
 */
export function ProfileSettingsPanel({ t }: SettingsPanelProps) {
  const { user } = useAuth();
  const rows = [
    { label: t("profil.data.name"), value: user?.name },
    { label: t("profil.data.username"), value: user?.username ? `@${user.username}` : null },
    { label: t("profil.data.email"), value: user?.email },
    { label: t("profil.data.phone"), value: user?.phone },
  ];

  return (
    <div className="flex flex-1 flex-col gap-4 p-6 md:p-8">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bg-muted text-action-ink">
          <User className={SIZE.iconMd} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="m-0 text-title font-medium text-text-primary">{t("profil.settings_profile.title")}</h3>
          <p className="mt-1 mb-0 text-body text-text-secondary">{t("profil.settings_profile.body")}</p>
        </div>
      </div>
      <dl className="m-0 grid grid-cols-1 gap-3 md:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className={PROFIL.label}>{row.label}</dt>
            <dd className={`${PROFIL.readonly} m-0`}>{row.value || "—"}</dd>
          </div>
        ))}
      </dl>
      <Link href={NAV_PROFILE.path} className={`${PROFIL.outlineButton} self-start`}>
        {t("profil.settings_link.open")}
        <ArrowRight className={SIZE.iconSm} aria-hidden="true" />
      </Link>
    </div>
  );
}

"use client";

import Link from "next/link";
import { ArrowRight, User } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { ReadonlyField } from "@/app/components/ui/field";
import { useAuth } from "@/app/context/AuthContext";
import { NAV_PROFILE } from "@/app/lib/nav-menu";
import { useTranslation } from "@/app/i18n";
import { SettingsPanel } from "./SettingsPanel";

/**
 * Tab "Profil & Akun" di Pengaturan (review keamanan R9). Data diri diubah di
 * halaman Profil saja, jadi hanya ada satu form: tab ini menampilkan datanya
 * tanpa bisa diubah, dengan tautan ke Profil. Form lama mengirim semua isian
 * sekaligus (termasuk email tanpa PIN dan foto sebesar 2 MB), menampilkan
 * "[object Object]" untuk error 422, dan punya log aktivitas contoh.
 */
export function ProfileSettingsPanel() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const rows = [
    { label: t("profil.data.name"), value: user?.name },
    { label: t("profil.data.username"), value: user?.username ? `@${user.username}` : null },
    { label: t("profil.data.email"), value: user?.email },
    { label: t("profil.data.phone"), value: user?.phone },
  ];

  return (
    <SettingsPanel icon={User} title={t("profil.settings_profile.title")} body={t("profil.settings_profile.body")}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {rows.map((row) => (
          <ReadonlyField key={row.label} label={row.label}>
            {row.value || "—"}
          </ReadonlyField>
        ))}
      </div>
      <Button asChild variant="outline" className="self-start">
        <Link href={NAV_PROFILE.path}>
          {t("profil.settings_link.open")}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </SettingsPanel>
  );
}

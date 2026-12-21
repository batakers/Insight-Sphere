"use client";

import { LogOut } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

interface ProfilHeaderProps {
  /** "Sari Wulandari", "Pemilik", "Semua cabang"; null while the profile loads. */
  name: string | null;
  role: string | null;
  branch: string | null;
  onLogout: () => void;
}

/** Kepala halaman Profil (papan): judul, nama · peran · cabang, dan Keluar. */
export function ProfilHeader({ name, role, branch, onLogout }: ProfilHeaderProps) {
  const { t } = useTranslation();
  const facts = [name, role, branch].filter((part): part is string => Boolean(part));

  return (
    <header className={PROFIL.header}>
      <div className="min-w-0">
        <h1 className={PROFIL.title}>{t("profil.title")}</h1>
        {facts.length > 0 ? (
          <p className={PROFIL.facts}>{facts.join(" · ")}</p>
        ) : (
          <span aria-hidden="true" className={cn(PROFIL.skeletonBlock, "mt-2 h-4 w-56")} />
        )}
      </div>
      <button type="button" onClick={onLogout} className={PROFIL.outlineButton}>
        <LogOut className={SIZE.iconSm} aria-hidden="true" />
        {t("profil.logout")}
      </button>
    </header>
  );
}

"use client";

import { LogOut } from "lucide-react";
import { RevealTitle } from "@/app/components/motion/Reveal";
import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { PROFIL } from "@/app/lib/profil-ui";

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
        <RevealTitle text={t("profil.title")} className={PROFIL.title} />
        {facts.length > 0 ? (
          <p className={PROFIL.facts}>{facts.join(" · ")}</p>
        ) : (
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-56" />
        )}
      </div>
      <Button variant="outline" onClick={onLogout}>
        <LogOut aria-hidden="true" />
        {t("profil.logout")}
      </Button>
    </header>
  );
}

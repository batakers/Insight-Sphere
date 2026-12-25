"use client";

import { LogOut } from "lucide-react";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";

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
    <PageHead
      title={t("profil.title")}
      facts={
        facts.length > 0 ? (
          <PageFacts>{facts.join(" · ")}</PageFacts>
        ) : (
          <Skeleton aria-hidden="true" className="mt-2 h-4 w-56" />
        )
      }
      more={[{ label: t("profil.logout"), icon: LogOut, onSelect: onLogout }]}
    />
  );
}

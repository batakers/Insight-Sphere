"use client";

import { Store } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS } from "@/app/domain/constants";
import { branchLabel } from "@/app/lib/nav-menu";
import { SIDEBAR } from "@/app/lib/nav";
import { SIZE } from "@/app/lib/spacing";
import { cn } from "@/app/lib/utils";

/**
 * Label cabang di sidebar dan menu layar penuh. Sampai Tahap 2 ini hanya
 * label, bukan pilihan (SPEC 7, R2): admin dan pemilik melihat "Semua
 * cabang", kasir dan manajer stok melihat nomor cabangnya sendiri dari akun
 * yang login, atau "Cabang belum diatur" kalau akunnya belum punya cabang.
 * Tidak ada nama atau jumlah cabang fiktif.
 */
export function BranchLabel({ collapsed = false, className }: { collapsed?: boolean; className?: string }) {
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const storeNbr = user?.storeNbr ?? null;
  const branch = branchLabel(role, storeNbr, ROLE_SETS.adminOwner);
  const label = branch.key === "shell.branch.own" ? t(branch.key, branch.params) : t(branch.key);

  if (collapsed) {
    return (
      <div title={label} className={cn("flex justify-center", className)}>
        <span className={SIDEBAR.branchTile} aria-hidden="true">
          <Store className={SIZE.iconMd} />
        </span>
        <span className="sr-only">{`${t("shell.branch.label")}: ${label}`}</span>
      </div>
    );
  }

  return (
    <div className={cn(SIDEBAR.branch, className)}>
      <span className={SIDEBAR.branchTile} aria-hidden="true">
        <Store className={SIZE.iconMd} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="sr-only">{`${t("shell.branch.label")}: `}</span>
        <span className="block truncate text-body font-medium">{label}</span>
      </span>
    </div>
  );
}

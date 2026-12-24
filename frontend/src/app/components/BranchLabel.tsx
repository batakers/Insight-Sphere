"use client";

import { ChevronsUpDown, Store } from "lucide-react";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS } from "@/app/domain/constants";
import { useBranchName } from "@/app/hooks/useBranchName";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { branchLabel } from "@/app/lib/nav-menu";
import { SIDEBAR } from "@/app/lib/nav";
import { T } from "@/app/lib/typography";
import { cn } from "@/app/lib/utils";

/**
 * Cabang di sidebar desktop dan sidebar geser HP (SPEC 4.5). Admin dan pemilik
 * memilih satu cabang atau semua cabang, dan pilihannya berlaku di semua
 * halaman operasional. Kasir dan manajer stok melihat nama cabangnya
 * sendiri (nomornya sampai namanya datang), atau "Cabang belum diatur" kalau akunnya belum punya cabang.
 * Selama daftar cabang belum datang, atau kalau cabangnya cuma satu, ini
 * tetap label biasa.
 */
export function BranchLabel({ collapsed = false, className }: { collapsed?: boolean; className?: string }) {
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const { canChoose, picked, branches, choose } = useBranchScope();
  const storeNbr = user?.storeNbr ?? null;
  const branch = branchLabel(role, storeNbr, ROLE_SETS.adminOwner);
  const ownLabel = branch.key === "shell.branch.own" ? t(branch.key, branch.params) : t(branch.key);
  const pickedLabel =
    picked === null
      ? null
      : (branches?.find((item) => item.store_nbr === picked)?.name ?? t("shell.branch.own", { nbr: picked }));
  const ownName = useBranchName(canChoose ? null : storeNbr);
  const label = pickedLabel ?? ownName ?? ownLabel;

  const picker =
    canChoose && branches && branches.length > 1 ? (
      <select
        aria-label={t("shell.branch.label")}
        value={picked ?? ""}
        onChange={(event) => choose(event.target.value === "" ? null : Number(event.target.value))}
        className={cn(T.input, SIDEBAR.branchSelect)}
      >
        <option value="">{t("shell.branch.all_count", { count: branches.length })}</option>
        {branches.map((item) => (
          <option key={item.store_nbr} value={item.store_nbr}>
            {item.name}
          </option>
        ))}
      </select>
    ) : null;

  if (collapsed) {
    return (
      <Tip side="right" text={label}>
        <div className={cn("flex justify-center", picker && SIDEBAR.branchPickerMini, className)}>
          <span className={SIDEBAR.branchTile} aria-hidden="true">
            <Store className="size-4.5" />
          </span>
          {picker ?? <span className="sr-only">{`${t("shell.branch.label")}: ${label}`}</span>}
        </div>
      </Tip>
    );
  }

  return (
    <div className={cn(SIDEBAR.branch, picker && SIDEBAR.branchPicker, className)}>
      <span className={SIDEBAR.branchTile} aria-hidden="true">
        <Store className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1" aria-hidden={picker ? true : undefined}>
        {picker ? null : <span className="sr-only">{`${t("shell.branch.label")}: `}</span>}
        <span className="block truncate text-body font-medium">{label}</span>
      </span>
      {picker ? <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-text-secondary" /> : null}
      {picker}
    </div>
  );
}

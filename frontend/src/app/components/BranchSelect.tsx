"use client";

import { NativeSelect } from "@/app/components/ui/native-select";
import type { BranchScopeState } from "@/app/hooks/useBranchScope";
import { useTranslation } from "@/app/i18n";

const ALL = "";

/**
 * The shared branch choice in the filter row of a page. Already there while the
 * branches load, or it would push the list down; gone for a shop with one branch.
 */
export function BranchSelect({ scope: { canChoose, picked, branches, choose } }: { scope: BranchScopeState }) {
  const { t } = useTranslation();
  if (!canChoose || (branches !== null && branches.length <= 1)) return null;
  return (
    <NativeSelect
      label={t("shell.branch.label")}
      value={picked ?? ALL}
      onChange={(event) => choose(event.target.value === ALL ? null : Number(event.target.value))}
    >
      <option value={ALL}>{t("common.all")}</option>
      {branches === null && picked !== null ? <option value={picked}>{t("shell.branch.own", { nbr: picked })}</option> : null}
      {branches?.map((branch) => (
        <option key={branch.store_nbr} value={branch.store_nbr}>
          {branch.name}
        </option>
      ))}
    </NativeSelect>
  );
}

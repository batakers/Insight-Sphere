"use client";

import type { UserRole } from "@/app/domain/constants";
import { ReadonlyField, SelectField } from "@/app/components/ui/field";
import { useTranslation } from "@/app/i18n";
import { needsBranch, ROLE_ORDER, type editBranchOptions } from "@/app/lib/pengguna-view";
import { roleLabel } from "./UserTable";

interface RoleFieldProps {
  id: string;
  value: UserRole;
  onChange: (role: UserRole) => void;
}

export function RoleField({ id, value, onChange }: RoleFieldProps) {
  const { t } = useTranslation();
  return (
    <SelectField
      id={id}
      label={t("pengguna.edit.role")}
      value={value}
      onChange={(next) => {
        const role = ROLE_ORDER.find((option) => option === next);
        if (role) onChange(role);
      }}
    >
      {ROLE_ORDER.map((role) => (
        <option key={role} value={role}>
          {roleLabel(t, role)}
        </option>
      ))}
    </SelectField>
  );
}

interface BranchFieldProps {
  id: string;
  /** Admin and owner see every branch, so there is nothing to choose. */
  role: UserRole;
  options: ReturnType<typeof editBranchOptions>;
  error: string | null;
  value: number | null;
  onChange: (storeNbr: number | null) => void;
}

export function BranchField({ id, role, options, error, value, onChange }: BranchFieldProps) {
  const { t } = useTranslation();
  if (!needsBranch(role)) {
    return (
      <ReadonlyField label={t("pengguna.edit.branch")} help={t("pengguna.edit.branch_all_help")}>
        {t("pengguna.branch.all")}
      </ReadonlyField>
    );
  }
  return (
    <SelectField
      id={id}
      label={t("pengguna.edit.branch")}
      error={error}
      value={value == null ? "" : String(value)}
      onChange={(next) => onChange(next ? Number(next) : null)}
    >
      <option value="">{t("pengguna.edit.choose_branch")}</option>
      {options.map((option) => {
        const name = option.name ?? t("pengguna.branch.number", { nbr: option.storeNbr });
        return (
          <option key={option.storeNbr} value={String(option.storeNbr)}>
            {option.inactive ? t("pengguna.branch.inactive", { name }) : name}
          </option>
        );
      })}
    </SelectField>
  );
}
